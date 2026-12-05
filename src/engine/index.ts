import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DimensionsByAspect, type ExportFormat, type Project } from '../shared/contracts.js';
import { getStylePreset } from '../styles/index.js';
import { resolvePathInsideConnectedFolders } from '../server/localFolders.js';

/**
 * Compiles a Frame Craft Project into a self-contained HyperFrames HTML composition document.
 * Used both for zero-compute live browser preview and as the deterministic input to the local render engine.
 */
export function compileCompositionHtml(
  project: Project,
  playheadMs?: number,
  opts?: { assetRewriter?: (html: string) => string }
): string {
  const dims = DimensionsByAspect[project.aspectRatio];
  const style = getStylePreset(project.styleId);
  const totalMs =
    project.scenes.length > 0
      ? Math.max(...project.scenes.map((s) => s.endMs), 1000)
      : Math.max(project.targetDurationMs, 1000);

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
      const bodyHtml = opts?.assetRewriter ? opts.assetRewriter(scene.html) : scene.html;
      const bodyCss = opts?.assetRewriter ? opts.assetRewriter(scene.css) : scene.css;
      return `
        <section
          class="clip fc-scene"
          data-scene-id="${scene.id}"
          data-start="${startSec}"
          data-duration="${durSec}"
          data-track-index="0"
          style="display:${isVisible ? 'flex' : 'none'};position:absolute;inset:0;width:100%;height:100%;"
        >
          <style>${bodyCss}</style>
          <div class="fc-scene-inner">${bodyHtml}</div>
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
    ${playheadMs != null ? `window.__fcSeek(${playheadMs});` : ''}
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

function slugifyTitle(title: string): string {
  const cleaned = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return cleaned || 'framecraft-video';
}

function formatTimestampForFile(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

export interface RenderResult {
  outputPath: string;
  filename: string;
  sizeBytes: number;
  format: ExportFormat;
}

/**
 * Writes the HyperFrames composition into a clean temp staging directory, copies any
 * referenced local connected-folder assets alongside it, and renders deterministically
 * via @hyperframes/producer straight into the user's local Videos folder (outputDir).
 */
export async function renderProjectLocal(opts: {
  project: Project;
  outputDir: string;
  format: ExportFormat;
  onProgress?: (pct: number) => void;
}): Promise<RenderResult> {
  if (opts.project.scenes.length === 0) {
    throw new Error('This project has no scenes yet. Ask your connected agent to create scenes before rendering.');
  }

  process.env.PRODUCER_RESTRICT_PAGE_NETWORK = 'true';
  fs.mkdirSync(opts.outputDir, { recursive: true });

  // Stage composition in a clean temp directory so the user's Videos folder only contains clean outputs
  const compDir = fs.mkdtempSync(path.join(os.tmpdir(), `framecraft-comp-${opts.project.id}-`));
  const stagedAssetsDir = path.join(compDir, 'local_assets');
  const copiedMap = new Map<string, string>();
  let assetCounter = 0;

  const assetRewriter = (raw: string): string => {
    const folders = opts.project.connectedFolders ?? [];
    if (folders.length === 0) return raw;
    return raw.replace(
      /\/api\/projects\/[^/"'\s)]+\/local-asset\?path=([^"'\s)&]+)/g,
      (match, encodedPath: string) => {
        try {
          const decoded = decodeURIComponent(encodedPath);
          const canonical = resolvePathInsideConnectedFolders(folders, decoded);
          if (!canonical || !fs.existsSync(canonical)) return match;
          let rel = copiedMap.get(canonical);
          if (!rel) {
            fs.mkdirSync(stagedAssetsDir, { recursive: true });
            const safeName = `${++assetCounter}_${path.basename(canonical).replace(/[^a-zA-Z0-9._-]/g, '_')}`;
            fs.copyFileSync(canonical, path.join(stagedAssetsDir, safeName));
            rel = `./local_assets/${safeName}`;
            copiedMap.set(canonical, rel);
          }
          return rel;
        } catch {
          return match;
        }
      }
    );
  };

  try {
    const indexPath = path.join(compDir, 'index.html');
    fs.writeFileSync(indexPath, compileCompositionHtml(opts.project, undefined, { assetRewriter }), 'utf8');

    opts.onProgress?.(8);

    const aspectSlug = opts.project.aspectRatio.replace(':', 'x');
    const baseName = `${slugifyTitle(opts.project.title)}_${aspectSlug}_${formatTimestampForFile()}`;
    const filename = opts.format === 'png-sequence' ? `${baseName}_frames` : `${baseName}.${opts.format}`;
    const finalPath = path.join(opts.outputDir, filename);

    // Invoke @hyperframes/producer's real createRenderJob + executeRenderJob API
    const producer = (await import('@hyperframes/producer')) as Record<string, unknown>;
    const createRenderJob = producer.createRenderJob as
      | ((config: Record<string, unknown>) => Record<string, unknown>)
      | undefined;
    const executeRenderJob = producer.executeRenderJob as
      | ((
          job: Record<string, unknown>,
          projectDir: string,
          outputPath: string,
          progressSink?: (job: Record<string, unknown>, message: string) => void
        ) => Promise<void>)
      | undefined;

    if (!createRenderJob || !executeRenderJob) {
      throw new Error('HyperFrames producer render API is unavailable in this installation.');
    }

    const job = createRenderJob({
      fps: opts.project.fps,
      quality: 'standard',
      format: opts.format
    });

    await executeRenderJob(job, compDir, finalPath, (renderJob) => {
      const rawProgress = typeof renderJob?.progress === 'number' ? renderJob.progress : 0;
      const normalized = rawProgress <= 1 ? rawProgress * 100 : rawProgress;
      const clamped = Math.min(98, Math.max(10, Math.round(normalized)));
      opts.onProgress?.(clamped);
    });

    if (!fs.existsSync(finalPath)) {
      throw new Error(`Render completed without creating output at ${finalPath}`);
    }

    const stat = fs.statSync(finalPath);
    const sizeBytes = stat.isDirectory() ? 0 : stat.size;
    opts.onProgress?.(100);

    return {
      outputPath: finalPath,
      filename,
      sizeBytes,
      format: opts.format
    };
  } finally {
    try {
      fs.rmSync(compDir, { recursive: true, force: true });
    } catch {
      // Non-fatal temp cleanup
    }
  }
}
