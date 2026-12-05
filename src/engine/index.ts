import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { DimensionsByAspect, type ExportFormat, type Project } from '../shared/contracts.js';
import { getStylePreset } from '../styles/index.js';

const execFileAsync = promisify(execFile);

/**
 * Compiles a framecraft Project into a self-contained HTML composition document.
 * Used both for zero-compute live browser preview and as the input to the local render engine.
 */
export function compileCompositionHtml(project: Project, playheadMs?: number): string {
  const dims = DimensionsByAspect[project.aspectRatio];
  const style = getStylePreset(project.styleId);
  const totalMs = Math.max(
    project.targetDurationMs,
    ...project.scenes.map((s) => s.endMs),
    1000
  );

  const scenesMarkup = project.scenes
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((scene) => {
      const startSec = (scene.startMs / 1000).toFixed(3);
      const durSec = Math.max(0.1, (scene.endMs - scene.startMs) / 1000).toFixed(3);
      const isVisible =
        playheadMs == null
          ? true
          : playheadMs >= scene.startMs && playheadMs <= scene.endMs;
      const overlayHtml = scene.overlays
        .map(
          (ov) =>
            `<div class="fc-overlay fc-overlay-${ov.kind}" data-overlay-id="${ov.id}" style="position:absolute;left:${ov.x}px;top:${ov.y}px;">${ov.text ?? ''}</div>`
        )
        .join('');
      return `
        <section
          class="clip fc-scene"
          data-scene-id="${scene.id}"
          data-start="${startSec}"
          data-duration="${durSec}"
          data-track-index="0"
          style="display:${isVisible ? 'flex' : 'none'};position:absolute;inset:0;width:100%;height:100%;"
        >
          <style>${scene.css}</style>
          <div class="fc-scene-inner">${scene.html}</div>
          ${overlayHtml}
        </section>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(project.title)}</title>
<style>
  :root { ${style.cssVars} }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 100%;
    height: 100%;
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--bg);
    color: var(--ink);
    font-family: var(--font-body);
    -webkit-font-smoothing: antialiased;
  }
  #composition {
    position: relative;
    width: ${dims.width}px;
    height: ${dims.height}px;
    flex-shrink: 0;
    transform-origin: center center;
    overflow: hidden;
    background: var(--bg);
  }
  .fc-scene-inner {
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    justify-content: center;
  }
  .fc-overlay {
    font-family: var(--font-display);
    color: var(--ink);
  }
  .fc-overlay-badge {
    background: var(--accent-soft);
    color: var(--accent);
    border: 1px solid var(--accent);
    padding: 8px 18px;
    border-radius: 999px;
    font-size: 24px;
    font-weight: 600;
  }
  ${style.motionCss}
</style>
</head>
<body>
  <div
    id="composition"
    data-composition-id="${escapeHtml(project.id)}"
    data-width="${dims.width}"
    data-height="${dims.height}"
    data-fps="${project.fps}"
    data-duration="${(totalMs / 1000).toFixed(3)}"
  >
    ${scenesMarkup}
  </div>
  <script>
    (function() {
      var comp = document.getElementById('composition');
      var W = ${dims.width};
      var H = ${dims.height};
      function fitStage() {
        if (!comp) return;
        var vw = window.innerWidth || W;
        var vh = window.innerHeight || H;
        var scale = Math.min(vw / W, vh / H);
        comp.style.transform = Math.abs(scale - 1) < 0.001 ? '' : 'scale(' + scale + ')';
      }
      fitStage();
      window.addEventListener('resize', fitStage);
    })();
    window.__fcSeek = function(ms) {
      var scenes = document.querySelectorAll('.fc-scene');
      scenes.forEach(function(el) {
        var s = parseFloat(el.getAttribute('data-start') || '0') * 1000;
        var d = parseFloat(el.getAttribute('data-duration') || '0') * 1000;
        el.style.display = (ms >= s && ms < s + d) ? 'flex' : 'none';
      });
    };
    window.__fcSeek(${playheadMs ?? 0});
    window.addEventListener('message', function(ev) {
      if (ev.data && ev.data.type === 'fc-seek' && typeof ev.data.ms === 'number') {
        window.__fcSeek(ev.data.ms);
      }
    });
  </script>
</body>
</html>`;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export interface RenderResult {
  outputPath: string;
  format: ExportFormat;
}

/**
 * Writes the composition to disk and invokes the local render engine in-process.
 * Keeps all engine imports isolated to this boundary and restricts page network access.
 */
export async function renderProjectLocal(opts: {
  project: Project;
  outputDir: string;
  format: ExportFormat;
  onProgress?: (pct: number) => void;
}): Promise<RenderResult> {
  process.env.PRODUCER_RESTRICT_PAGE_NETWORK = 'true';
  const compDir = path.join(opts.outputDir, `comp_${opts.project.id}`);
  fs.mkdirSync(compDir, { recursive: true });
  const indexPath = path.join(compDir, 'index.html');
  fs.writeFileSync(indexPath, compileCompositionHtml(opts.project), 'utf8');

  opts.onProgress?.(10);

  const ext = opts.format === 'png-sequence' ? 'mp4' : opts.format;
  const mp4Path = path.join(opts.outputDir, `${opts.project.id}_${Date.now()}.mp4`);
  const finalPath = path.join(
    opts.outputDir,
    opts.format === 'png-sequence' ? `${opts.project.id}_${Date.now()}_frames` : `${opts.project.id}_${Date.now()}.${ext}`
  );

  // Use the pinned local render engine in-process via dynamic import at this boundary
  const producer = (await import('@hyperframes/producer')) as Record<string, unknown>;
  const createRenderJob = producer.createRenderJob as
    | ((input: Record<string, unknown>) => Promise<Record<string, unknown>>)
    | undefined;
  const executeRenderJob = producer.executeRenderJob as
    | ((job: Record<string, unknown>, hooks?: Record<string, unknown>) => Promise<void>)
    | undefined;

  if (!createRenderJob || !executeRenderJob) {
    throw new Error('Local render engine API is unavailable in this installation.');
  }

  const dims = DimensionsByAspect[opts.project.aspectRatio];
  const job = await createRenderJob({
    projectDir: compDir,
    entryHtml: indexPath,
    outputPath: mp4Path,
    width: dims.width,
    height: dims.height,
    fps: opts.project.fps,
    restrictNetwork: true
  });

  await executeRenderJob(job, {
    onProgress: (p: number) => {
      const scaled = Math.min(85, Math.max(10, Math.round(10 + p * 75)));
      opts.onProgress?.(scaled);
    }
  });

  if (opts.format === 'mp4') {
    opts.onProgress?.(100);
    return { outputPath: mp4Path, format: 'mp4' };
  }

  // Transcode locally with FFmpeg to WebM / MOV / GIF / PNG sequence
  if (opts.format === 'png-sequence') {
    fs.mkdirSync(finalPath, { recursive: true });
    await execFileAsync('ffmpeg', ['-y', '-i', mp4Path, path.join(finalPath, 'frame_%05d.png')]);
  } else if (opts.format === 'webm') {
    await execFileAsync('ffmpeg', ['-y', '-i', mp4Path, '-c:v', 'libvpx-vp9', '-crf', '30', '-b:v', '0', finalPath]);
  } else if (opts.format === 'mov') {
    await execFileAsync('ffmpeg', ['-y', '-i', mp4Path, '-c:v', 'prores_ks', '-profile:v', '3', finalPath]);
  } else if (opts.format === 'gif') {
    await execFileAsync('ffmpeg', [
      '-y',
      '-i',
      mp4Path,
      '-vf',
      'fps=15,scale=720:-1:flags=lanczos',
      finalPath
    ]);
  }

  opts.onProgress?.(100);
  return { outputPath: finalPath, format: opts.format };
}
