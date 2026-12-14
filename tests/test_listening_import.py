"""Development pipeline checks; no model or network required."""
import importlib.util
from pathlib import Path
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("listening_import", ROOT / "scripts/listening/import_audio.py")
pipeline = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pipeline)


class ImportPermissionsTest(unittest.TestCase):
    def test_verified_noncommercial_sources_are_accepted(self):
        self.assertEqual(pipeline.approved_source("silencio-global-french")["license"], "CC-BY-NC-4.0")
        self.assertEqual(pipeline.approved_source("podga-02")["license"], "CC-BY-NC-SA-4.0")

    def test_restricted_and_unverified_sources_are_rejected(self):
        for source in ["talkbank-callfriend", "ldc2019s18", "sors-ton-vocal", "maprof-dialogues", "invented-source"]:
            with self.subTest(source=source), self.assertRaises(ValueError):
                pipeline.approved_source(source)

    def test_unreviewed_host_or_dataset_path_is_not_downloaded(self):
        source = pipeline.approved_source("silencio-global-french")
        with patch("urllib.request.urlopen") as request:
            for url in ["http://huggingface.co/anything", "https://unreviewed.example/clip.wav", "https://huggingface.co/datasets/unreviewed/resolve/main/audio.wav"]:
                with self.assertRaises(ValueError):
                    pipeline.download(url, ROOT / ".local-media/must-not-exist.wav", source)
            request.assert_not_called()

    def test_invalid_custom_metadata_fails_before_download(self):
        with patch.object(pipeline, "read_json", return_value=[{"sourceId": "silencio-global-french", "sourceRecording": "clip.wav", "sourceUrl": "https://example.test"}]), patch.object(pipeline, "approved_source", return_value={}), patch.object(pipeline, "download") as request:
            with self.assertRaises(ValueError):
                pipeline.register("test-manifest.json")
            request.assert_not_called()

    def test_path_traversal_in_original_name_is_rejected(self):
        with patch.object(pipeline, "read_json", return_value=[{"sourceId": "silencio-global-french", "sourceRecording": "../outside.wav"}]), patch.object(pipeline, "approved_source", return_value={}), patch.object(pipeline, "download") as request:
            with self.assertRaises(ValueError):
                pipeline.register("test-manifest.json")
            request.assert_not_called()


if __name__ == "__main__":
    unittest.main()
