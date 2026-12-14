"""License-gated, local audio curation. Fetch, transcribe and export are separate steps.

Transcription is draft evidence, never automatic approval. Editorial annotations and
boundary/privacy checks must be supplied before a clip can enter the app manifest.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import urllib.parse
import urllib.request

ROOT = Path(__file__).resolve().parents[2]
LOCAL = ROOT / ".local-media"
TOOLS = ROOT / ".local-tools/media"
if TOOLS.exists():
    sys.path.insert(0, str(TOOLS))


def read_json(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def write_json(path, data):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def digest(path):
    h = hashlib.sha256()
    with Path(path).open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def approved_source(source_id):
    sources = read_json(ROOT / "listening/sources.json")["sources"]
    source = next((s for s in sources if s["id"] == source_id), None)
    required = ["license", "licenseUrl", "licenseEvidence", "attribution", "permittedUsage", "downloadHosts", "downloadPrefixes"]
    if not source or source.get("redistribution") != "permitted" or not all(source.get(key) for key in required):
        raise ValueError("Source lacks documented permission to redistribute. Do not download or publish it.")
    return source


def download(url, target, source):
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme != "https" or parsed.hostname not in source["downloadHosts"] or not any(url.startswith(prefix) for prefix in source.get("downloadPrefixes", [])):
        raise ValueError("Download URL must use HTTPS on an explicitly reviewed source host")
    target = Path(target)
    target.parent.mkdir(parents=True, exist_ok=True)
    if not target.exists():
        partial = target.with_suffix(target.suffix + ".part")
        with urllib.request.urlopen(url, timeout=90) as response, partial.open("wb") as output:
            while chunk := response.read(1024 * 1024):
                output.write(chunk)
        partial.replace(target)


def merge_inventory(items):
    path = LOCAL / "inventory.json"
    existing = read_json(path)["accepted"] if path.exists() else []
    mapping = {(i["sourceId"], i["sourceRecording"]): i for i in existing}
    mapping.update({(i["sourceId"], i["sourceRecording"]): i for i in items})
    write_json(path, {"accepted": list(mapping.values())})


def register(manifest_path):
    """Import additional sources only after their permissions enter sources.json."""
    items = []
    for entry in read_json(manifest_path):
        source = approved_source(entry["sourceId"])
        if Path(entry["sourceRecording"]).name != entry["sourceRecording"]:
            raise ValueError("A source recording name must not contain a path")
        for field in ["speakerId", "regionalAccent", "accentEvidence", "recordingKind", "revision"]:
            if not isinstance(entry.get(field), str) or not entry[field].strip():
                raise ValueError(f"Missing documented metadata: {field}")
        if Path(entry["sourceRecording"]).suffix.lower() not in [".wav", ".mp3", ".mp4", ".m4a", ".flac", ".opus", ".ogg"]:
            raise ValueError("Unsupported original recording filename")
        target = LOCAL / entry["sourceId"] / entry["sourceRecording"]
        download(entry["sourceUrl"], target, source)
        items.append({**entry, "localOriginal": str(target.relative_to(ROOT)).replace("\\", "/"), "sha256": digest(target), "media": probe(target)})
    merge_inventory(items)
    print(f"Registered {len(items)} authorized originals", flush=True)


def ffmpeg():
    import imageio_ffmpeg
    return imageio_ffmpeg.get_ffmpeg_exe()


def probe(path):
    import av
    with av.open(str(path)) as container:
        stream = container.streams.audio[0]
        return {"duration": float(container.duration / av.time_base), "sampleRate": stream.codec_context.sample_rate, "channels": stream.codec_context.channels}


def acquire_silencio():
    source = approved_source("silencio-global-french")
    location = LOCAL / "silencio"
    revision = source["revision"]
    base = f"https://huggingface.co/datasets/SilencioNetwork/global-french-speech/resolve/{revision}/"
    download(base + "README.md", location / "README.md", source)
    if "license: cc-by-nc-4.0" not in (location / "README.md").read_text(encoding="utf-8"):
        raise ValueError("The source license does not match the reviewed permission record")
    download(base + "french_canada/free_speech/metadata.csv", location / "metadata.csv", source)
    rows = list(csv.DictReader((location / "metadata.csv").open(encoding="utf-8-sig")))
    accepted, excluded = [], []
    for row in rows:
        reason = None
        languages = json.loads(row["languages_data"])
        if "Québec" not in row["dialect"] or row["mother_tongue"] != "French" or not any(x["language"] == "French" and x["level"] == "native" for x in languages):
            reason = "No native Quebec French attribution in the supplied metadata"
        elif float(row["duration"]) < 30:
            reason = "Original is shorter than 30 seconds; no padding, looping or concatenation"
        elif row["type_of_script"] != "free_speech":
            reason = "Not spontaneous speech"
        if reason:
            excluded.append({"recording": row["file_name"], "reason": reason})
            continue
        target = location / Path(row["file_name"]).name
        url = base + "french_canada/free_speech/" + row["file_name"]
        download(url, target, source)
        accepted.append({"sourceId": source["id"], "sourceRecording": row["file_name"], "sourceUrl": url, "revision": revision, "localOriginal": str(target.relative_to(ROOT)).replace("\\", "/"), "sha256": digest(target), "media": probe(target), "speakerId": row["speaker_id"], "ageBand": row["age_band"], "regionalAccent": row["dialect"], "accentEvidence": "Contributor self-report in source metadata; not independently inferred", "prompt": row["script"].splitlines()[0].lstrip("# "), "sourceTranscript": row["transcript"], "sourceTranscriptStatus": "ASR-generated, not human-reviewed", "recordingKind": "prompted spontaneous monologue", "environment": row["location"], "reportedNoise": row["noise_sources"]})
    write_json(location / "inventory.json", {"revision": revision, "accepted": accepted, "excluded": excluded})
    merge_inventory(accepted)
    print(f"Downloaded {len(accepted)} eligible originals; excluded {len(excluded)}.", flush=True)


def transcribe(model_path, source_id=None, start=None, end=None):
    import numpy as np
    from faster_whisper import WhisperModel
    if not Path(model_path).is_dir():
        raise ValueError("Supply an existing local Whisper model directory. Runtime model downloads are disabled.")
    model = WhisperModel(str(model_path), device="cpu", compute_type="int8", cpu_threads=6, local_files_only=True)
    inventory = read_json(LOCAL / "inventory.json")
    for item in inventory["accepted"]:
        if source_id and item["sourceId"] != source_id:
            continue
        window = item.get("transcriptionWindow", {"start": 0, "end": item["media"]["duration"]})
        if start is not None or end is not None:
            window = {"start": start if start is not None else 0, "end": end if end is not None else item["media"]["duration"]}
        tag = f"-{window['start']}-{window['end']}" if item.get("transcriptionWindow") or start is not None or end is not None else ""
        target = LOCAL / "transcripts" / Path(model_path).name / (Path(item["localOriginal"]).stem + tag + ".json")
        if target.exists():
            continue
        decoded = subprocess.run([ffmpeg(), "-hide_banner", "-loglevel", "error", "-i", str(ROOT / item["localOriginal"]), "-ss", str(window["start"]), "-t", str(window["end"] - window["start"]), "-f", "f32le", "-ac", "1", "-ar", "16000", "pipe:1"], stdout=subprocess.PIPE, check=True).stdout
        samples = np.frombuffer(decoded, dtype=np.float32)
        segments, info = model.transcribe(samples, language="fr", beam_size=5, word_timestamps=True, vad_filter=True, condition_on_previous_text=False, initial_prompt="Transcription fidèle de français québécois spontané. Conserver les hésitations, les répétitions et les expressions familières. Ne pas reformuler.")
        rows = []
        for index, s in enumerate(segments):
            rows.append({"start": s.start + window["start"], "end": s.end + window["start"], "text": s.text, "avgLogprob": s.avg_logprob, "noSpeechProbability": s.no_speech_prob, "words": [{"start": w.start + window["start"], "end": w.end + window["start"], "word": w.word, "probability": w.probability} for w in s.words or []]})
            if index and index % 20 == 0:
                write_json(target.with_suffix(".partial.json"), {"recording": item["sourceRecording"], "window": window, "status": "incomplete draft", "segments": rows})
                print(f"Progress {item['speakerId']}: source {s.end + window['start']:.1f}s", flush=True)
        write_json(target, {"model": Path(model_path).name, "status": "draft; cross-check against source and audio before publication", "recording": item["sourceRecording"], "language": info.language, "segments": rows})
        print(f"Transcribed {item['speakerId']}: {len(rows)} segments", flush=True)


def export(editorial_path):
    editorial = read_json(editorial_path)
    inventory = {(x["sourceId"], x["sourceRecording"]): x for x in read_json(LOCAL / "inventory.json")["accepted"]}
    clips, intervals, hashes = [], {}, set()
    for entry in editorial:
        source = approved_source(entry["sourceId"])
        item = inventory[(entry["sourceId"], entry["sourceRecording"])]
        start, end = float(entry["start"]), float(entry["end"])
        if start < 0 or not 30 <= end - start <= 60 or end > item["media"]["duration"] + .05:
            raise ValueError(f"{entry['id']}: invalid 30–60 second source interval")
        if not entry.get("boundaryChecked") or not entry.get("privacyChecked"):
            raise ValueError(f"{entry['id']}: explicit boundary and privacy review required")
        if entry.get("transcriptStatus") not in ["source-and-local-asr-compared", "local-asr-compared", "human-reviewed"]:
            raise ValueError(f"{entry['id']}: transcript review status required")
        interval_key = item["sha256"]
        for a, b in intervals.setdefault(interval_key, []):
            if max(a, start) < min(b, end) - .01:
                raise ValueError("Overlapping clips from the same source are prohibited")
        intervals[interval_key].append((start, end))
        if not re.fullmatch(r"qc-[a-z0-9-]+", entry["id"]):
            raise ValueError("Unsafe clip ID")
        output = ROOT / "listening/audio" / (entry["id"] + ".mp3")
        output.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run([ffmpeg(), "-hide_banner", "-loglevel", "error", "-y", "-i", str(ROOT / item["localOriginal"]), "-ss", str(start), "-t", str(end-start), "-map_metadata", "-1", "-vn", "-c:a", "libmp3lame", "-b:a", "80k", "-ac", "1", str(output)], check=True)
        content_hash = digest(output)
        if content_hash in hashes:
            raise ValueError("Duplicate audio content")
        hashes.add(content_hash)
        media = probe(output)
        clips.append({**{k: v for k, v in entry.items() if k not in ["start", "end", "boundaryChecked", "privacyChecked"]}, "language": "fr", "type": "quebec-listening", "audio": "audio/" + output.name, "duration": round(media["duration"], 3), "sha256": content_hash, "source": {"id": source["id"], "title": source["title"], "url": item["sourceUrl"], "recording": item["sourceRecording"], "revision": item["revision"], "originalSha256": item["sha256"], "start": start, "end": end, "attribution": source["attribution"], "license": source["license"], "licenseUrl": source["licenseUrl"], "permittedUsage": source["permittedUsage"], "changes": "Sentence-boundary excerpt; encoded as mono MP3. Original voice and speed preserved. Local ASR transcription with explicitly marked uncertainties; standard-French reformulation, questions and explanations added."}, "speakerId": item["speakerId"], "ageBand": item.get("ageBand", "Not documented"), "regionalAccent": item["regionalAccent"], "accentEvidence": item["accentEvidence"], "recordingKind": entry.get("recordingKind", item["recordingKind"])})
    write_json(ROOT / "listening/clips.json", {"version": 1, "target": 200, "clips": clips})
    print(f"Exported {len(clips)} clips. Validate with npm run validate:listening.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("fetch-silencio")
    extra = commands.add_parser("register")
    extra.add_argument("--manifest", type=Path, required=True)
    trans = commands.add_parser("transcribe")
    trans.add_argument("--model", type=Path, required=True)
    trans.add_argument("--source", type=str)
    trans.add_argument("--start", type=float)
    trans.add_argument("--end", type=float)
    out = commands.add_parser("export")
    out.add_argument("--editorial", type=Path, required=True)
    args = parser.parse_args()
    if args.command == "fetch-silencio":
        acquire_silencio()
    elif args.command == "transcribe":
        transcribe(args.model, args.source, args.start, args.end)
    elif args.command == "register":
        register(args.manifest)
    else:
        export(args.editorial)


if __name__ == "__main__":
    main()
