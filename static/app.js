// ── State ────────────────────────────────────────────────────────────────────
let ws = null;
let audioCtx = null;
let mediaStream = null;
let scriptNode = null;
let segments = []; // finalized realtime segments

// ── DOM refs ─────────────────────────────────────────────────────────────────
const btnStart    = document.getElementById("btn-start");
const btnStop     = document.getElementById("btn-stop");
const btnClear    = document.getElementById("btn-clear");
const btnCopy     = document.getElementById("btn-copy");
const btnDownload = document.getElementById("btn-download");
const latencySel  = document.getElementById("latency-select");
const statusBadge = document.getElementById("status-badge");
const partialEl   = document.getElementById("partial-text");
const transcriptPanel = document.getElementById("transcript-panel");
const subtitleArea    = document.getElementById("subtitle-area");

// ── Helpers ───────────────────────────────────────────────────────────────────
function setStatus(s) {
  statusBadge.textContent = s;
  statusBadge.className = "status-badge " + s;
}

function fmtTime(sec) {
  if (sec == null) return "";
  const m = Math.floor(sec / 60).toString().padStart(2, "0");
  const s = (sec % 60).toFixed(1).padStart(4, "0");
  return `${m}:${s}`;
}

function appendSegment(seg) {
  segments.push(seg);
  if (transcriptPanel.querySelector(".placeholder")) {
    transcriptPanel.innerHTML = "";
  }
  const line = document.createElement("div");
  line.className = "segment-line";
  line.innerHTML = `
    <span class="ts">${fmtTime(seg.start)}–${fmtTime(seg.end)}</span>
    <span class="seg-text">${escHtml(seg.text)}</span>
  `;
  transcriptPanel.appendChild(line);
  transcriptPanel.scrollTop = transcriptPanel.scrollHeight;

  if (segments.length > 0) {
    btnCopy.disabled = false;
    btnDownload.disabled = false;
  }
}

function escHtml(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function buildTranscriptText() {
  return segments.map(s => `[${fmtTime(s.start)}–${fmtTime(s.end)}] ${s.text}`).join("\n");
}

// ── Audio pipeline ────────────────────────────────────────────────────────────
async function startCapture() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error(
      "Microphone access requires a secure context. Open the app via http://localhost:8765 (not 0.0.0.0 or an IP address)."
    );
  }
  mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });

  audioCtx = new AudioContext({ sampleRate: 16000 });
  const source = audioCtx.createMediaStreamSource(mediaStream);

  // ScriptProcessorNode: buffer 4096, 1 input channel, 0 output channels
  scriptNode = audioCtx.createScriptProcessor(4096, 1, 1);
  source.connect(scriptNode);
  scriptNode.connect(audioCtx.destination);

  scriptNode.onaudioprocess = (e) => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const float32 = e.inputBuffer.getChannelData(0);
    const int16 = new Int16Array(float32.length);
    for (let i = 0; i < float32.length; i++) {
      let v = float32[i] * 32768;
      if (v > 32767) v = 32767;
      if (v < -32768) v = -32768;
      int16[i] = v;
    }
    ws.send(int16.buffer);
  };
}

function stopCapture() {
  if (scriptNode) {
    scriptNode.disconnect();
    scriptNode.onaudioprocess = null;
    scriptNode = null;
  }
  if (audioCtx) {
    audioCtx.close();
    audioCtx = null;
  }
  if (mediaStream) {
    mediaStream.getTracks().forEach(t => t.stop());
    mediaStream = null;
  }
}

// ── WebSocket ────────────────────────────────────────────────────────────────
function openWS() {
  const proto = location.protocol === "https:" ? "wss" : "ws";
  ws = new WebSocket(`${proto}://${location.host}/ws`);
  ws.binaryType = "arraybuffer";

  ws.onopen = async () => {
    ws.send(JSON.stringify({ latency: latencySel.value }));
    setStatus("connecting");
    try {
      await startCapture();
    } catch (err) {
      console.error("Mic error:", err);
      setStatus("error");
      partialEl.textContent = "Error: " + err.message;
      ws.close();
    }
  };

  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.type === "status") {
      setStatus(msg.status);
    } else if (msg.type === "text_delta") {
      partialEl.textContent += msg.text;
    } else if (msg.type === "segment") {
      appendSegment(msg);
      partialEl.textContent = "";
    } else if (msg.type === "done") {
      partialEl.textContent = "";
    }
  };

  ws.onerror = () => setStatus("error");
  ws.onclose = () => {
    stopCapture();
    setStatus("idle");
    btnStart.disabled = false;
    btnStop.disabled = true;
  };
}

// ── Realtime controls ─────────────────────────────────────────────────────────
btnStart.addEventListener("click", () => {
  btnStart.disabled = true;
  btnStop.disabled = false;
  setStatus("connecting");
  openWS();
});

btnStop.addEventListener("click", () => {
  btnStop.disabled = true;
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: "stop" }));
  }
  stopCapture();
});

btnClear.addEventListener("click", () => {
  segments = [];
  partialEl.textContent = "";
  transcriptPanel.innerHTML = '<p class="placeholder">Finalized transcript segments will appear here…</p>';
  btnCopy.disabled = true;
  btnDownload.disabled = true;
});

btnCopy.addEventListener("click", () => {
  navigator.clipboard.writeText(buildTranscriptText()).catch(() => {});
});

btnDownload.addEventListener("click", () => {
  const blob = new Blob([buildTranscriptText()], { type: "text/plain" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "transcript.txt";
  a.click();
});

// ── Offline transcription ─────────────────────────────────────────────────────
const btnTranscribe    = document.getElementById("btn-transcribe");
const btnOfflineClear  = document.getElementById("btn-offline-clear");
const audioFileInput   = document.getElementById("audio-file");
const optDiarize       = document.getElementById("opt-diarize");
const optWords         = document.getElementById("opt-words");
const optBias          = document.getElementById("opt-bias");
const offlineResults   = document.getElementById("offline-results");
const offlineStatus    = document.getElementById("offline-status-badge");

const SPEAKER_COLORS = ["spk-0", "spk-1", "spk-2", "spk-3", "spk-4"];
const speakerMap = {};

function speakerClass(speakerId) {
  if (!speakerId) return "";
  if (!(speakerId in speakerMap)) {
    const idx = Object.keys(speakerMap).length % SPEAKER_COLORS.length;
    speakerMap[speakerId] = SPEAKER_COLORS[idx];
  }
  return speakerMap[speakerId];
}

function renderOfflineResults(data) {
  offlineResults.innerHTML = "";
  Object.keys(speakerMap).forEach(k => delete speakerMap[k]);

  if (data.segments && data.segments.length === 0 && data.text) {
    const p = document.createElement("p");
    p.className = "full-text";
    p.textContent = data.text;
    offlineResults.appendChild(p);
  }

  if (data.segments && data.segments.length > 0) {
    const h = document.createElement("h3");
    h.textContent = "Segments";
    offlineResults.appendChild(h);

    const list = document.createElement("div");
    list.className = "segments-list";

    data.segments.forEach(seg => {
      const row = document.createElement("div");
      row.className = "offline-segment";

      const ts = document.createElement("span");
      ts.className = "ts";
      ts.textContent = `${fmtTime(seg.start)}–${fmtTime(seg.end)}`;

      const text = document.createElement("span");
      text.textContent = seg.text;

      row.appendChild(ts);

      if (seg.speaker_id) {
        const chip = document.createElement("span");
        chip.className = `speaker-chip ${speakerClass(seg.speaker_id)}`;
        chip.textContent = seg.speaker_id.replace("_", " ");
        row.appendChild(chip);
      }

      row.appendChild(text);
      list.appendChild(row);
    });
    offlineResults.appendChild(list);
  }

  if (data.words && data.words.length > 0) {
    const h = document.createElement("h3");
    h.textContent = "Word Timestamps";
    offlineResults.appendChild(h);

    const track = document.createElement("div");
    track.className = "words-track";

    data.words.forEach(w => {
      const chip = document.createElement("span");
      chip.className = "word-chip";
      chip.textContent = w.text;
      const tip = document.createElement("span");
      tip.className = "word-ts";
      tip.textContent = fmtTime(w.start);
      chip.appendChild(tip);
      track.appendChild(chip);
    });
    offlineResults.appendChild(track);
  }
}

audioFileInput.addEventListener("change", () => {
  offlineResults.innerHTML = "";
  offlineStatus.style.display = "none";
  btnOfflineClear.style.display = "none";
});

btnOfflineClear.addEventListener("click", () => {
  audioFileInput.value = "";
  optDiarize.checked = false;
  optWords.checked = false;
  optBias.value = "";
  offlineResults.innerHTML = "";
  offlineStatus.style.display = "none";
  btnOfflineClear.style.display = "none";
});

btnTranscribe.addEventListener("click", async () => {
  const file = audioFileInput.files[0];
  if (!file) { alert("Please select an audio file."); return; }

  btnTranscribe.disabled = true;
  btnOfflineClear.style.display = "none";
  offlineStatus.style.display = "inline";
  offlineStatus.textContent = "processing…";
  offlineResults.innerHTML = "";

  const form = new FormData();
  form.append("file", file);
  form.append("diarize", optDiarize.checked);
  form.append("word_timestamps", optWords.checked);
  form.append("context_bias", optBias.value.trim());

  try {
    const res = await fetch("/transcribe", { method: "POST", body: form });
    if (!res.ok) {
      const err = await res.text();
      throw new Error(err);
    }
    const data = await res.json();
    renderOfflineResults(data);
    offlineStatus.textContent = "done";
    btnOfflineClear.style.display = "inline";
  } catch (err) {
    offlineStatus.textContent = "error";
    offlineResults.innerHTML = `<p style="color:var(--red)">Error: ${escHtml(String(err))}</p>`;
    btnOfflineClear.style.display = "inline";
  } finally {
    btnTranscribe.disabled = false;
  }
});
