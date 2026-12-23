
/* PraCorsair AI Studio — local gameplay visual scan prototype.
   Local-only browser processing. No video upload, semantic AI, or cut export. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const anchor = $('inspectSection');
  if (!anchor || $('gameplayAnalysis')) return;

  const style = document.createElement('style');
  style.textContent = `
    #gameplayAnalysis .analysis-note{font-size:13px;color:#aab5c5;line-height:1.5}
    #gameplayAnalysis .candidate{display:flex;gap:10px;align-items:center;justify-content:space-between;padding:12px 0;border-bottom:1px solid #2a3545}
    #gameplayAnalysis .candidate-main{min-width:0;flex:1}
    #gameplayAnalysis .candidate-main b{display:block;line-height:1.4}
    #gameplayAnalysis .candidate-main small{display:block;margin-top:4px;color:#97a5b8}
    #gameplayAnalysis .candidate button{padding:9px 12px;white-space:nowrap;background:#29364a;color:#fff}
    #gameplayAnalysis video{width:100%;max-height:260px;background:#000;border-radius:10px;margin-top:10px}
    #gameplayAnalysis input[type=file]{width:100%;padding:12px;border:1px dashed #59677c;border-radius:10px;color:#aab5c5;margin:8px 0}
    #gameplayAnalysis .analysis-results{max-height:520px;overflow:auto}
    #gameplayAnalysis .analysis-status{padding:11px;border-left:3px solid #d9b76e;background:#0e141e;border-radius:6px;margin:10px 0;color:#dce3ed;overflow-wrap:anywhere}
    #gameplayAnalysis .analysis-ok{border-color:#58b98a}
    #gameplayAnalysis .analysis-warn{border-color:#e3a34b}
    @media(max-width:520px){#gameplayAnalysis .candidate{align-items:flex-start}#gameplayAnalysis .candidate button{font-size:12px}}
  `;
  document.head.append(style);

  const section = document.createElement('section');
  section.id = 'gameplayAnalysis';
  section.className = 'card';
  section.innerHTML = `
    <h2>4. Gameplay analysis & cut suggestions</h2>
    <p class="muted">Select an original gameplay recording from your phone. The scan runs locally in this browser; your video is not uploaded.</p>
    <input id="paAnalysisFile" type="file" accept="video/*">
    <div id="paAnalysisStatus" class="analysis-status">Choose a video to begin.</div>
    <div class="row">
      <button id="paAnalyseBtn" disabled>Analyse gameplay</button>
      <button id="paCancelBtn" class="secondary" disabled>Cancel scan</button>
    </div>
    <video id="paAnalysisVideo" controls playsinline preload="metadata"></video>
    <div id="paAnalysisSummary" class="muted"></div>
    <div id="paAnalysisCandidates" class="analysis-results"></div>
    <p class="analysis-note">This prototype flags possible black/loading screens, long low-motion sections and large visual changes. It cannot tell whether a quiet moment is intentional, and it does not yet export cuts. Review every suggestion manually.</p>
  `;
  anchor.insertAdjacentElement('afterend', section);

  const fileInput = $('paAnalysisFile');
  const video = $('paAnalysisVideo');
  const scanBtn = $('paAnalyseBtn');
  const cancelBtn = $('paCancelBtn');
  const results = $('paAnalysisCandidates');
  let objectUrl = null, cancelled = false, scanning = false;

  function showStatus(message, kind = '') {
    const el = $('paAnalysisStatus');
    el.className = 'analysis-status' + (kind ? ' analysis-' + kind : '');
    el.textContent = message;
  }

  function timeLabel(seconds) {
    const s = Math.floor(seconds);
    return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60]
      .map(v => String(v).padStart(2, '0')).join(':');
  }

  function seekTo(time) {
    return new Promise((resolve, reject) => {
      if (Math.abs(video.currentTime - time) < 0.05) {
        resolve();
        return;
      }
      const cleanup = () => {
        video.removeEventListener('seeked', onSeeked);
        video.removeEventListener('error', onError);
      };
      const onSeeked = () => { cleanup(); resolve(); };
      const onError = () => { cleanup(); reject(new Error('The browser could not read a video frame.')); };
      video.addEventListener('seeked', onSeeked, { once: true });
      video.addEventListener('error', onError, { once: true });
      try {
        video.currentTime = Math.min(time, Math.max(0, video.duration - 0.05));
      } catch (error) {
        cleanup();
        reject(error);
      }
    });
  }

  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 54;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  function readFrame() {
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let luminance = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      luminance += 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2];
    }
    return { pixels, brightness: luminance / (pixels.length / 4) };
  }

  function frameDifference(a, b) {
    let total = 0;
    for (let i = 0; i < a.length; i += 4) {
      total += (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])) / 3;
    }
    return total / (a.length / 4) / 255;
  }

  function renderCandidates(candidates) {
    results.replaceChildren();
    candidates.sort((a, b) => a.time - b.time);
    if (!candidates.length) {
      const p = document.createElement('p');
      p.textContent = 'No strong visual candidates found. Review the recording manually.';
      results.append(p);
      return;
    }
    candidates.forEach(candidate => {
      const row = document.createElement('div');
      row.className = 'candidate';
      const main = document.createElement('div');
      main.className = 'candidate-main';
      const title = document.createElement('b');
      title.textContent = timeLabel(candidate.time) + ' · ' + candidate.reason;
      const detail = document.createElement('small');
      detail.textContent = 'Visual heuristic · review before cutting';
      main.append(title, detail);
      const button = document.createElement('button');
      button.className = 'secondary';
      button.textContent = 'Review';
      button.addEventListener('click', async () => {
        try {
          video.pause();
          await seekTo(candidate.time);
          video.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } catch (error) {
          showStatus(error.message, 'warn');
        }
      });
      row.append(main, button);
      results.append(row);
    });
  }

  fileInput.addEventListener('change', () => {
    const file = fileInput.files && fileInput.files[0];
    results.replaceChildren();
    $('paAnalysisSummary').textContent = '';
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = null;

    if (!file) {
      scanBtn.disabled = true;
      return;
    }
    if (!file.type.startsWith('video/')) {
      showStatus('Please choose a video file.', 'warn');
      scanBtn.disabled = true;
      return;
    }
    objectUrl = URL.createObjectURL(file);
    video.src = objectUrl;
    scanBtn.disabled = false;
    showStatus('Selected: ' + file.name + ' · ' + (file.size / 1048576).toFixed(1) + ' MB. Loading video metadata...');
    video.onloadedmetadata = () => showStatus(
      'Ready · ' + timeLabel(video.duration) + ' · ' + video.videoWidth + '×' + video.videoHeight,
      'ok'
    );
    video.onerror = () => showStatus('This video format could not be opened. Try an MP4 recording.', 'warn');
  });

  cancelBtn.addEventListener('click', () => {
    cancelled = true;
    showStatus('Cancelling after the current frame...', 'warn');
  });

  scanBtn.addEventListener('click', async () => {
    if (!video.src || !Number.isFinite(video.duration) || video.duration <= 0) {
      showStatus('Select a video and wait for it to load before scanning.', 'warn');
      return;
    }
    if (scanning) return;

    scanning = true;
    cancelled = false;
    scanBtn.disabled = true;
    cancelBtn.disabled = false;
    results.replaceChildren();

    const duration = video.duration;
    const interval = duration > 1800 ? 3 : duration > 600 ? 2 : 1;
    const total = Math.min(1800, Math.ceil(duration / interval));
    const candidates = [];
    let previous = null, blackStart = null, staticStart = null, processed = 0;

    try {
      for (let i = 0; i < total; i++) {
        if (cancelled) break;
        const t = Math.min(i * interval, Math.max(0, duration - 0.1));
        await seekTo(t);
        const frame = readFrame();
        processed++;

        const isBlack = frame.brightness < 13;
        const diff = previous ? frameDifference(previous.pixels, frame.pixels) : 1;

        if (isBlack && blackStart === null) blackStart = t;
        if (!isBlack && blackStart !== null) {
          if (t - blackStart >= 2) candidates.push({ time: blackStart, reason: 'Possible black/loading screen' });
          blackStart = null;
        }

        if (previous && !isBlack && !previous.black && diff < 0.006) {
          if (staticStart === null) staticStart = previous.time;
        } else if (staticStart !== null) {
          if (t - staticStart >= 8) candidates.push({ time: staticStart, reason: 'Long low-motion section' });
          staticStart = null;
        }

        if (previous && !isBlack && !previous.black && diff > 0.22) {
          candidates.push({ time: t, reason: 'Large visual change' });
        }

        previous = { pixels: frame.pixels, time: t, black: isBlack };

        if (i === total - 1) {
          if (blackStart !== null && t - blackStart >= 2) candidates.push({ time: blackStart, reason: 'Possible black/loading screen' });
          if (staticStart !== null && t - staticStart >= 8) candidates.push({ time: staticStart, reason: 'Long low-motion section' });
        }

        if (processed % 5 === 0 || i === total - 1) {
          showStatus('Scanning locally: ' + processed + ' / ' + total + ' samples (' + Math.round(processed / total * 100) + '%).');
        }
      }

      renderCandidates(candidates);
      $('paAnalysisSummary').textContent = 'Scanned ' + processed + ' frames at approximately ' + interval +
        '-second intervals. Found ' + candidates.length + ' review markers. These are not confirmed unwanted sections.';
      showStatus(
        cancelled ? 'Scan cancelled. Partial results are shown.' : 'Scan complete. Review the suggested timestamps before editing.',
        cancelled ? 'warn' : 'ok'
      );
    } catch (error) {
      showStatus('Scan stopped: ' + error.message, 'warn');
    } finally {
      scanning = false;
      scanBtn.disabled = false;
      cancelBtn.disabled = true;
    }
  });

  window.addEventListener('beforeunload', () => {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  });
})();
