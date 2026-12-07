/* Home: reads builds/index.json and builds the project cards.
   Fully static, no API: works the same on GitHub Pages. */

const $ = s => document.querySelector(s);
const grid = $('#projects');

function esc(s) {
  return String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function progressOf(build) {
  let data = {};
  try { data = JSON.parse(localStorage.getItem(`buildbook:${build.id}`)) || {}; } catch {}
  const checks = data.checks || {};
  const done = (build.steps || []).filter((s, i) =>
    (s.check || []).length && s.check.every((_, j) => checks[`s${i}-${j}`])
  ).length;
  return { done, total: (build.steps || []).length };
}

/* link al repo quando siamo su github.io.
   Project site: <owner>.github.io/<repo>/… → owner sta nell'host, repo nel path.
   User site:    <owner>.github.io/…         → si linka il profilo. */
function repoLink() {
  const a = $('#repo-link');
  const m = /^([a-z0-9-]+)\.github\.io$/i.exec(location.hostname);
  if (!m) return;
  const owner = m[1];
  const repo = location.pathname.split('/').filter(Boolean)[0];
  a.href = repo ? `https://github.com/${owner}/${repo}` : `https://github.com/${owner}`;
  a.textContent = repo ? 'Repository ↗' : 'GitHub ↗';
  a.hidden = false;
}

function card(build, meta) {
  const { done, total } = progressOf(build);
  const pct = total ? Math.round((done / total) * 100) : 0;
  const el = document.createElement('article');
  el.className = 'proj';
  /* Cover: build.cover wins; otherwise the conventional preview.jpg, then
     preview.png, then the exported render. */
  const base = meta.coverBase || '';
  const cover = build.cover ? base + build.cover : `${base}preview.jpg`;
  const fallback = [`${base}preview.png`, `${base}renders/assembled.png`];
  el.innerHTML = `
    <a class="proj-cover" href="planner.html?build=${encodeURIComponent(build.id)}" aria-label="${esc(build.title)}">
      <img src="${esc(cover)}" alt="" loading="lazy">
      <span class="proj-badge">${esc(build.rev || 'rev')}</span>
    </a>
    <div class="proj-body">
      <div class="proj-kicker">${escapeTags(build.tags)}<span>${total} steps</span></div>
      <h2><a href="planner.html?build=${encodeURIComponent(build.id)}">${esc(build.title)}</a></h2>
      <p>${esc(build.subtitle || build.blurb || '')}</p>
      <div class="proj-foot">
        <span class="proj-prog"><i style="width:${pct}%"></i></span>
        <span class="mono">${done}/${total}</span>
        <span class="go">Open →</span>
      </div>
    </div>`;
  const img = el.querySelector('img');
  if (img) {
    let next = 0;
    img.addEventListener('error', () => {
      if (next < fallback.length) img.src = fallback[next++];
      else img.remove();
    });
  }
  return el;
}

function escapeTags(tags) {
  return (tags || []).map(t => `<span class="tag">${esc(t)}</span>`).join('');
}

async function boot() {
  repoLink();
  grid.innerHTML = '';
  let index;
  try {
    const r = await fetch('builds/index.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error(`builds/index.json: HTTP ${r.status}`);
    index = await r.json();
  } catch (err) {
    grid.innerHTML = `<div class="home-empty">Cannot read <code>builds/index.json</code>.<br><span class="mono">${esc(err.message)}</span></div>`;
    return;
  }

  const list = index.projects || [];
  if (!list.length) {
    grid.innerHTML = '<div class="home-empty">No projects: add an id to <code>builds/index.json</code>.</div>';
    return;
  }

  const projects = await Promise.all(list.map(async entry => {
    const id = typeof entry === 'string' ? entry : entry.id;
    const meta = typeof entry === 'string' ? {} : entry;
    const base = `builds/${id}/`;
    try {
      const r = await fetch(base + 'build.json', { cache: 'no-cache' });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const build = await r.json();
      build.id = build.id || id;
      return { build, meta: { ...meta, coverBase: base } };
    } catch (err) {
      return {
        build: { id, title: id, subtitle: `build.json unreadable (${err.message})`, steps: [], tags: [] },
        meta: { coverBase: base }
      };
    }
  }));

  grid.innerHTML = '';
  for (const { build, meta } of projects) grid.appendChild(card(build, meta));
}

boot();
