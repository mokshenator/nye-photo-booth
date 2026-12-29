// Camera stream: opening, switching, watching for it stopping, grabbing frames.
export class Camera {
  constructor(video) {
    this.video = video;
    this.facing = 'user';
    this.stream = null;
    this.onproblem = () => {};
    this.onready = () => {};
    this.opening = 0;
    this.lastTime = -1;
    this.stalled = 0; // seconds without a new frame
    setInterval(() => this.#watch(), 1000);
  }

  get live() {
    const t = this.stream?.getVideoTracks()[0];
    return !!t && t.readyState === 'live' && this.video.videoWidth > 0 && this.video.readyState >= 2;
  }

  async start(facing = this.facing) {
    const attempt = ++this.opening;
    this.stop();
    this.facing = facing;
    if (!navigator.mediaDevices?.getUserMedia) return this.#fail('unsupported');
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: facing }, width: { ideal: 4096 }, height: { ideal: 3072 }, frameRate: { ideal: 30 } },
      });
    } catch (e) {
      if (attempt !== this.opening) return false;
      return this.#fail({ NotAllowedError: 'blocked', SecurityError: 'blocked', NotFoundError: 'missing', OverconstrainedError: 'missing', NotReadableError: 'busy', AbortError: 'busy' }[e.name] || 'stopped');
    }
    if (attempt !== this.opening) { stream.getTracks().forEach((t) => t.stop()); return false; }
    this.stream = stream;
    const track = stream.getVideoTracks()[0];
    await this.#raiseResolution(track);
    if (attempt !== this.opening) return false;
    track.addEventListener('ended', () => { if (this.stream === stream) this.#fail('stopped'); });
    this.video.srcObject = stream;
    this.video.classList.toggle('mirrored', facing === 'user');
    try { await this.video.play(); } catch { /* the watchdog reports it if it never plays */ }
    this.lastTime = -1; this.stalled = 0;
    this.onready();
    return true;
  }

  // Safari picks a preset near the ideal size; ask again if the camera can do more.
  async #raiseResolution(track) {
    try {
      const cap = track.getCapabilities?.(), now = track.getSettings?.();
      if (!cap?.width?.max || !cap?.height?.max || !now?.width) return;
      if (cap.width.max * cap.height.max > now.width * now.height * 1.05) {
        await track.applyConstraints({ width: { ideal: cap.width.max }, height: { ideal: cap.height.max } });
      }
    } catch { /* keep the size we already have */ }
  }

  stop() {
    const s = this.stream;
    this.stream = null;
    s?.getTracks().forEach((t) => t.stop());
    this.video.srcObject = null;
  }

  // Called when the page comes back into view.
  async resume() {
    if (!this.stream) return;
    if (this.stream.getVideoTracks()[0]?.readyState !== 'live') return this.start();
    this.stalled = 0;
    try { await this.video.play(); } catch { /* watchdog */ }
  }

  grab() {
    const c = document.createElement('canvas');
    c.width = this.video.videoWidth; c.height = this.video.videoHeight;
    c.getContext('2d').drawImage(this.video, 0, 0); // never mirrored
    return c;
  }

  #watch() {
    if (!this.stream || document.hidden) { this.stalled = 0; return; }
    const t = this.video.currentTime;
    if (t !== this.lastTime) { this.lastTime = t; this.stalled = 0; }
    else if (++this.stalled >= 6) // counts checks, so a moment when the page was busy is no false alarm
      this.#fail('stopped');
  }

  #fail(kind) { this.stop(); this.onproblem(kind); return false; }
}
