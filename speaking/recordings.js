/* Audio stays in IndexedDB on this browser. No network operations. */
window.LocalRecordings = class {
    async db() {
        if (!window.indexedDB) throw new Error('Local recording storage is unavailable in this browser.');
        if (!this.connection) this.connection = new Promise((resolve, reject) => {
            const request = indexedDB.open('wordrandom-speaking-audio', 1);
            request.onupgradeneeded = () => request.result.createObjectStore('recordings');
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
            request.onblocked = () => reject(new Error('Close other app tabs to enable recording storage.'));
        });
        return this.connection;
    }
    async transaction(mode, action) {
        const db = await this.db();
        return new Promise((resolve, reject) => {
            const tx = db.transaction('recordings', mode), request = action(tx.objectStore('recordings'));
            tx.oncomplete = () => resolve(request.result);
            tx.onerror = () => reject(tx.error);
            tx.onabort = () => reject(tx.error || new Error('Audio storage was interrupted.'));
        });
    }
    put(id, blob) { return this.transaction('readwrite', store => store.put(blob, id)); }
    get(id) { return this.transaction('readonly', store => store.get(id)); }
    remove(id) { return this.transaction('readwrite', store => store.delete(id)); }
    async start() {
        if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error('Recording needs a supported browser on HTTPS or localhost. You can still practise with the timer.');
        await this.db();
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        this.stream = stream;
        try {
            const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find(type => MediaRecorder.isTypeSupported(type));
            const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
            this.recorder = recorder; this.chunks = [];
            recorder.ondataavailable = event => { if (event.data.size) this.chunks.push(event.data); };
            this.finished = new Promise(resolve => {
                recorder.onstop = () => { stream.getTracks().forEach(track => track.stop()); resolve(new Blob(this.chunks, { type: recorder.mimeType })); };
                recorder.onerror = () => { stream.getTracks().forEach(track => track.stop()); resolve(null); };
            });
            recorder.start(1000);
        } catch (error) { stream.getTracks().forEach(track => track.stop()); throw error; }
    }
    pause() { if (this.recorder?.state === 'recording') this.recorder.pause(); }
    resume() { if (this.recorder?.state === 'paused') this.recorder.resume(); }
    async stop() {
        if (!this.recorder) return null;
        if (this.recorder.state !== 'inactive') this.recorder.stop();
        const result = await this.finished; this.recorder = null; this.stream = null; return result;
    }
};
