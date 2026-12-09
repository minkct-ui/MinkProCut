// Chip trạng thái hàng đợi AI trên thanh trên cùng: “🧠 2 việc · 45%”. Bấm mở danh sách việc (tiến độ, huỷ từng việc).
import { bus } from '../core/store.js';
import { jobs, activeJobs, cancelJob } from '../core/aiqueue.js';
import { h } from '../core/util.js';

export function initAiChip(anchor) {
  const chip = h('button', { class: 'btn ghost ai-chip', id: 'aiChip', title: 'Việc AI đang chạy nền — bấm để xem / huỷ', style: { display: 'none' } });
  const pop = h('div', { class: 'ai-pop', style: { display: 'none' } });
  anchor.before(chip); document.body.append(pop);
  const place = () => { const r = chip.getBoundingClientRect(); pop.style.top = r.bottom + 6 + 'px'; pop.style.right = Math.max(8, innerWidth - r.right) + 'px'; };
  const icon = { queued: '⏸', running: '⏳', done: '✅', error: '⚠', cancelled: '✖' };
  const paint = () => {
    const act = activeJobs(), run = act.find((j) => j.state === 'running');
    chip.style.display = jobs.length ? '' : 'none';
    chip.classList.toggle('busy', !!act.length);
    chip.textContent = act.length ? `🧠 ${act.length > 1 ? act.length + ' việc · ' : ''}${run ? Math.round(run.p * 100) + '%' : 'chờ'}` : '🧠 Xong';
    if (!jobs.length) pop.style.display = 'none';
    if (pop.style.display === 'none') return;
    pop.replaceChildren(h('div', { class: 'ai-pop-h' }, 'Việc AI chạy nền'), ...jobs.map((j) => h('div', { class: 'ai-job ' + j.state },
      h('div', { class: 'ai-job-t' }, h('span', {}, `${icon[j.state]} ${j.label}`),
        (j.state === 'queued' || j.state === 'running') ? h('button', { class: 'ibtn', title: 'Huỷ việc này', onclick: () => cancelJob(j.id) }, '✖') : null),
      j.state === 'running' ? h('div', { class: 'progress' }, h('div', { style: { width: (j.p * 100).toFixed(1) + '%' } })) : null,
      h('div', { class: 'hint' }, j.state === 'error' ? String(j.error?.message || j.error) : j.state === 'queued' ? 'Đang chờ việc trước xong…' : j.state === 'cancelled' ? 'Đã huỷ' : j.state === 'done' ? 'Xong' : j.text || ''))),
      h('div', { class: 'hint' }, 'AI chạy trong luồng riêng: vẫn cắt ghép, xem lại bình thường. Kết quả được thêm vào project khi xong (Ctrl+Z hoàn tác).'));
    place();
  };
  chip.onclick = (e) => { e.stopPropagation(); pop.style.display = pop.style.display === 'none' ? '' : 'none'; paint(); };
  document.addEventListener('pointerdown', (e) => { if (pop.style.display !== 'none' && !pop.contains(e.target) && e.target !== chip) pop.style.display = 'none'; });
  bus.on('aiqueue', paint);
  addEventListener('beforeunload', (e) => { if (activeJobs().length) { e.preventDefault(); e.returnValue = ''; } });
  paint();
}
