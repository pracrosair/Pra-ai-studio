
/* PraCorsair AI Studio — YouTube URL review add-on.
   Works alongside PraCorsair_gameplay_analysis.js.
   Uses YouTube's official embedded player for playback and manual timestamps.
   It does not download YouTube streams or automatically extract video frames. */
(() => {
  'use strict';

  const section = document.getElementById('gameplayAnalysis');
  if (!section || section.dataset.youtubeReviewReady === 'true') return;
  section.dataset.youtubeReviewReady = 'true';

  const $ = id => document.getElementById(id);
  const fileInput = $('paAnalysisFile');
  const fileStatus = $('paAnalysisStatus');
  const fileRow = $('paAnalyseBtn') && $('paAnalyseBtn').parentElement;
  const fileVideo = $('paAnalysisVideo');
  const fileSummary = $('paAnalysisSummary');
  const fileCandidates = $('paAnalysisCandidates');
  const fileNote = section.querySelector('p.analysis-note');

  if (!fileInput || !fileStatus || !fileRow || !fileVideo) {
    section.dataset.youtubeReviewReady = 'false';
    return;
  }

  const style = document.createElement('style');
  style.textContent = `
    #gameplayAnalysis .pa-modebar{display:flex;gap:8px;margin:12px 0}
    #gameplayAnalysis .pa-modebar button{flex:1;background:#29364a;color:#fff}
    #gameplayAnalysis .pa-modebar button.active{background:#d9b76e;color:#16130b}
    #gameplayAnalysis .pa-url-pane input,#gameplayAnalysis .pa-url-pane select{width:100%;padding:12px;border:1px solid #3a475b;border-radius:10px;background:#0e141e;color:#fff;margin:8px 0}
    #gameplayAnalysis .pa-youtube-frame{width:100%;aspect-ratio:16/9;min-height:190px;background:#000;border-radius:10px;overflow:hidden;margin:10px 0}
    #gameplayAnalysis .pa-youtube-frame iframe{width:100%;height:100%;border:0}
    #gameplayAnalysis .pa-url-status{padding:11px;border-left:3px solid #d9b76e;background:#0e141e;border-radius:6px;margin:10px 0;color:#dce3ed;overflow-wrap:anywhere}
    #gameplayAnalysis .pa-url-status.ok{border-color:#58b98a}
    #gameplayAnalysis .pa-url-status.warn{border-color:#e3a34b}
    #gameplayAnalysis .pa-marker{display:flex;gap:8px;align-items:center;justify-content:space-between;padding:11px 0;border-bottom:1px solid #2a3545}
    #gameplayAnalysis .pa-marker-main{min-width:0;flex:1}
    #gameplayAnalysis .pa-marker-main b{display:block}
    #gameplayAnalysis .pa-marker-main small{display:block;color:#97a5b8;margin-top:4px}
    #gameplayAnalysis .pa-marker-actions{display:flex;gap:5px}
    #gameplayAnalysis .pa-marker-actions button{padding:8px 10px;background:#29364a;color:#fff;font-size:12px}
    #gameplayAnalysis .pa-url-help{font-size:12px;color:#aab5c5;line-height:1.5}
    @media(max-width:520px){#gameplayAnalysis .pa-marker{align-items:flex-start}}
  `;
  document.head.append(style);

  const intro = section.querySelector('p.muted');
  if (intro) {
    intro.textContent = 'Choose either an original video file or a YouTube URL. Both options are available below.';
  }

  const modeBar = document.createElement('div');
  modeBar.className = 'pa-modebar';
  modeBar.innerHTML =
    '<button type="button" id="paFileMode" class="active">Video file</button>' +
    '<button type="button" id="paUrlMode">YouTube URL</button>';

  const filePane = document.createElement('div');
  filePane.id = 'paFilePane';
  [fileInput, fileStatus, fileRow, fileVideo, fileSummary, fileCandidates, fileNote]
    .filter(Boolean).forEach(node => filePane.append(node));

  const urlPane = document.createElement('div');
  urlPane.id = 'paUrlPane';
  urlPane.className = 'pa-url-pane hidden';
  urlPane.innerHTML =
    '<p class="pa-url-help">Paste a YouTube video link, or use the URL already entered in Section 3. Playback uses YouTube\'s official embedded player.</p>' +
    '<input id="paYoutubeUrl" type="text" placeholder="Paste YouTube watch, Shorts, live or youtu.be URL">' +
    '<div class="row">' +
      '<button type="button" id="paUseInspectedUrl" class="secondary">Use URL from Section 3</button>' +
      '<button type="button" id="paLoadYoutube">Load YouTube video</button>' +
    '</div>' +
    '<div id="paUrlStatus" class="pa-url-status">Paste a YouTube URL and load it.</div>' +
    '<div id="paYoutubeFrame" class="pa-youtube-frame"><div id="paYoutubePlayer"></div></div>' +
    '<div class="row">' +
      '<button type="button" id="paMarkTimestamp" disabled>Mark current timestamp</button>' +
      '<button type="button" id="paExportMarkers" class="secondary" disabled>Export timestamps CSV</button>' +
    '</div>' +
    '<select id="paMarkerType" aria-label="Timestamp type">' +
      '<option>Highlight</option><option>Boss / combat</option><option>Cinematic moment</option><option>Possible cut</option><option>Shorts moment</option><option>Review later</option>' +
    '</select>' +
    '<p id="paMarkerSummary" class="pa-url-help">No timestamps marked yet.</p>' +
    '<div id="paYoutubeMarkers"></div>' +
    '<p class="pa-url-help">Important: YouTube URL mode supports playback and manual timestamp bookmarks. The embedded player does not expose video frames to this page, so it cannot automatically detect scenes or cuts. Some videos may block embedding. Use the original video file tab for automatic visual scanning.</p>' +
    '<p><a id="paOpenYoutube" href="#" target="_blank" rel="noopener" class="hidden">Open this video on YouTube</a></p>';

  section.append(modeBar, filePane, urlPane);

  let player = null;
  let playerReady = false;
  let activeVideoId = '';
  let markers = [];

  function setUrlStatus(message, kind) {
    const el = $('paUrlStatus');
    el.className = 'pa-url-status' + (kind ? ' ' + kind : '');
    el.textContent = message;
  }

  function formatTime(seconds) {
    const s = Math.max(0, Math.floor(seconds));
    return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60]
      .map(n => String(n).padStart(2, '0')).join(':');
  }

  function getVideoId(raw) {
    try {
      const url = new URL(raw.trim());
      const host = url.hostname.toLowerCase();
      let id = '';
      if (host === 'youtu.be') {
        id = url.pathname.split('/').filter(Boolean)[0] || '';
      } else if (host === 'youtube.com' || host.endsWith('.youtube.com')) {
        id = url.searchParams.get('v') || '';
        if (!id) {
          const match = url.pathname.match(/^\/(?:shorts|live|embed|v)\/([^/?]+)/);
          if (match) id = match[1];
        }
      }
      return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
    } catch (_) {
      return null;
    }
  }

  function loadPlayerApi() {
    if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
    return new Promise((resolve, reject) => {
      let finished = false;
      const timeout = setTimeout(() => {
        if (!finished) {
          finished = true;
          reject(new Error('The YouTube player did not load. Check your internet connection and try again.'));
        }
      }, 18000);

      const previous = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        if (typeof previous === 'function') {
          try { previous(); } catch (_) {}
        }
        if (finished) return;
        finished = true;
        clearTimeout(timeout);
        if (window.YT && window.YT.Player) resolve(window.YT);
        else reject(new Error('The YouTube player API did not initialise.'));
      };

      if (!document.querySelector('script[data-pa-youtube-api]')) {
        const script = document.createElement('script');
        script.src = 'https://www.youtube.com/iframe_api';
        script.async = true;
        script.dataset.paYoutubeApi = 'true';
        script.onerror = () => {
          if (finished) return;
          finished = true;
          clearTimeout(timeout);
          reject(new Error('Could not load YouTube player. Check your connection.'));
        };
        document.head.append(script);
      }
    });
  }

  function setMode(mode) {
    const fileMode = mode === 'file';
    filePane.classList.toggle('hidden', !fileMode);
    urlPane.classList.toggle('hidden', fileMode);
    $('paFileMode').classList.toggle('active', fileMode);
    $('paUrlMode').classList.toggle('active', !fileMode);
    if (!fileMode && !$('paYoutubeUrl').value.trim()) {
      const inspected = $('videoUrl');
      if (inspected && inspected.value.trim()) $('paYoutubeUrl').value = inspected.value.trim();
    }
  }

  $('paFileMode').addEventListener('click', () => setMode('file'));
  $('paUrlMode').addEventListener('click', () => setMode('url'));

  function updateMarkerSummary() {
    $('paMarkerSummary').textContent = markers.length + ' manual timestamp bookmark' +
      (markers.length === 1 ? '' : 's') + ' for this video. Export to keep a copy.';
    $('paExportMarkers').disabled = markers.length === 0;
  }

  function renderMarkers() {
    const list = $('paYoutubeMarkers');
    list.replaceChildren();
    markers.forEach((marker, index) => {
      const row = document.createElement('div');
      row.className = 'pa-marker';

      const main = document.createElement('div');
      main.className = 'pa-marker-main';
      const title = document.createElement('b');
      title.textContent = formatTime(marker.time) + ' · ' + marker.label;
      const detail = document.createElement('small');
      detail.textContent = 'Manual bookmark';
      main.append(title, detail);

      const actions = document.createElement('div');
      actions.className = 'pa-marker-actions';

      const seek = document.createElement('button');
      seek.type = 'button';
      seek.textContent = 'Go to';
      seek.addEventListener('click', () => {
        if (player && playerReady) {
          player.seekTo(marker.time, true);
          player.playVideo();
        }
      });

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = 'Remove';
      remove.addEventListener('click', () => {
        markers.splice(index, 1);
        renderMarkers();
        updateMarkerSummary();
      });

      actions.append(seek, remove);
      row.append(main, actions);
      list.append(row);
    });
    updateMarkerSummary();
  }

  async function loadYouTubeVideo() {
    const id = getVideoId($('paYoutubeUrl').value);
    if (!id) {
      setUrlStatus('That is not a valid YouTube video URL. Paste a watch, Shorts, live or youtu.be link.', 'warn');
      return;
    }

    activeVideoId = id;
    markers = [];
    renderMarkers();
    playerReady = false;
    $('paMarkTimestamp').disabled = true;
    $('paOpenYoutube').href = 'https://www.youtube.com/watch?v=' + encodeURIComponent(id);
    $('paOpenYoutube').classList.remove('hidden');
    setUrlStatus('Loading YouTube player. This mode supports playback and manual timestamp bookmarks.');

    if (player && typeof player.destroy === 'function') {
      try { player.destroy(); } catch (_) {}
      player = null;
    }
    $('paYoutubeFrame').innerHTML = '<div id="paYoutubePlayer"></div>';

    try {
      const YT = await loadPlayerApi();
      if (activeVideoId !== id) return;
      player = new YT.Player('paYoutubePlayer', {
        width: '100%',
        height: '220',
        videoId: id,
        playerVars: { playsinline: 1, rel: 0, enablejsapi: 1 },
        events: {
          onReady: () => {
            playerReady = true;
            $('paMarkTimestamp').disabled = false;
            setUrlStatus('Player ready. Play the video, pause at a moment and tap Mark current timestamp.', 'ok');
          },
          onError: event => {
            playerReady = false;
            $('paMarkTimestamp').disabled = true;
            let message = 'The video could not be played in the embedded player.';
            if (event.data === 100) message = 'This video is unavailable or private to this player.';
            if (event.data === 101 || event.data === 150) message = 'The owner does not allow this video to play on other websites. Tap Open this video on YouTube instead.';
            if (event.data === 5) message = 'The embedded player could not play this video format.';
            setUrlStatus(message, 'warn');
          }
        }
      });
    } catch (error) {
      setUrlStatus(error.message + ' You can still open the video on YouTube.', 'warn');
    }
  }

  $('paUseInspectedUrl').addEventListener('click', () => {
    const inspected = $('videoUrl');
    if (inspected && inspected.value.trim()) {
      $('paYoutubeUrl').value = inspected.value.trim();
      loadYouTubeVideo();
    } else {
      setUrlStatus('No URL is entered in Section 3 yet. Paste a YouTube link above.', 'warn');
    }
  });

  $('paLoadYoutube').addEventListener('click', loadYouTubeVideo);

  $('paMarkTimestamp').addEventListener('click', () => {
    if (!player || !playerReady || !activeVideoId) return;
    const seconds = Number(player.getCurrentTime());
    const label = $('paMarkerType').value;
    markers.push({ time: seconds, label, videoId: activeVideoId });
    markers.sort((a, b) => a.time - b.time);
    renderMarkers();
    setUrlStatus('Saved bookmark at ' + formatTime(seconds) + ' · ' + label + '.', 'ok');
  });

  $('paExportMarkers').addEventListener('click', () => {
    if (!markers.length) return;
    const rows = [['Video URL', 'Timestamp seconds', 'Timestamp', 'Marker']];
    markers.forEach(marker => rows.push([
      'https://www.youtube.com/watch?v=' + marker.videoId,
      marker.time.toFixed(2),
      formatTime(marker.time),
      marker.label
    ]));
    const csv = rows.map(row => row.map(value =>
      '"' + String(value).replace(/"/g, '""') + '"'
    ).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'PraCorsair_YouTube_timestamps.csv';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  window.addEventListener('beforeunload', () => {
    if (player && typeof player.destroy === 'function') {
      try { player.destroy(); } catch (_) {}
    }
  });
})();
