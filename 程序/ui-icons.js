// 线框图标沿用按钮已有的中文名称，鼠标悬停和屏幕阅读器均可读出用途。
const paths={
 quick:'M13 2 5 13h6l-1 9 9-13h-7z',
 shot:'M3 7h11v10H3z M14 10l6-3v10l-6-3',
 actor:'M12 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M6 20v-3a6 6 0 0 1 12 0v3',
 roles:'M4 7h16 M4 17h16 M8 4v6 M16 14v6',
 set:'M3 9l9-5 9 5-9 5z M3 9v8l9 5 9-5V9 M12 14v8',
 libraryBack:'M10 5 3 12l7 7 M4 12h16',
 dupClip:'M8 8h12v12H8z M4 15V4h11', dropClip:'M4 7h16 M9 7V4h6v3 M7 7l1 13h8l1-13 M10 10v7 M14 10v7',
 leftClip:'M19 12H5 M10 6l-6 6 6 6',rightClip:'M5 12h14 M14 6l6 6-6 6'
};
export function icon(key){
 return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[key]+'"/></svg>';
}
export function setIcons(){
 for(const b of document.querySelectorAll('#tabs button,#dupClip,#dropClip,#leftClip,#rightClip,#libraryBack')){
  const name=b.getAttribute('aria-label')||b.title||b.textContent;
  b.title=name;b.setAttribute('aria-label',name);b.innerHTML=icon(b.dataset.tab||b.id);
 }
}
