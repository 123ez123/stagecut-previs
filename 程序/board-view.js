// 两种视图共用同一组镜头节点。切换只改变排版，不调用选镜，也不重建对白或移动播放头。
export function activeClipScroller() {
 const board = document.getElementById('boardScroller');
 return board && !board.hidden ? board : document.getElementById('cutScroller');
}

export function initBoardView({reveal, scheduleThumbs}) {
 const switcher = document.getElementById('sequenceViews');
 const board = document.getElementById('boardScroller');
 const rail = document.getElementById('rail');
 const audio = document.getElementById('cutScroller');
 const ruler = document.getElementById('editRuler');
 const timeline = rail.closest('.timeline');
 const viewKey = 'stagecut-sequence-view';
 function show(view) {
  const cards = view === 'board';
  for (const button of switcher.querySelectorAll('button')) {
   button.setAttribute('aria-pressed', String(button.dataset.sequenceView === view));
  }
  timeline.classList.toggle('viewBoard', cards);
  if (cards) {
   board.hidden = false;
   board.append(rail);
  } else {
   ruler.after(rail);
   board.hidden = true;
  }
  // 等宽卡和按帧铺开的对白各有刻度；切换时把同一播放帧带入对白可见区。
  const needle = document.getElementById('sequenceNeedle');
  const frameX = needle.offsetLeft;
  if (frameX < audio.scrollLeft + 64 || frameX >= audio.scrollLeft + audio.clientWidth) {
   audio.scrollLeft = Math.max(0, frameX - audio.clientWidth * 0.35);
  }
  if (cards) reveal();
  scheduleThumbs();
 }
 switcher.addEventListener('click', event => {
  const button = event.target.closest('[data-sequence-view]');
  if (!button) return;
  show(button.dataset.sequenceView);
  try { localStorage.setItem(viewKey, button.dataset.sequenceView); } catch {}
 });
 board.addEventListener('scroll', scheduleThumbs, {passive:true});
 let savedView;
 try { savedView = localStorage.getItem(viewKey); } catch {}
 show(savedView === 'board' ? 'board' : 'timeline');
}
