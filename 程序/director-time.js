// 区分时间上的回看与人物目光回看；“回头看/回到门口”仍是连续时空。
export function inferredTimeCut(card,previous){
 const entry=card?.entry||'',carry=previous?.carry||'';
 return /(首帧|画面|镜头)?(?:回到|切回|退回)(?:先前|先前的|此前|刚才|稍早|几分钟前|数分钟前|过去的|被遮住的那一刻)|(?:插叙|闪回|重现|复现)(?:镜头|画面|到|遮挡期间|先前|刚才)/.test(entry)
  ||/(?:切回|回到)(?:当下|现在(?:的时间|时刻))/.test(entry+' '+carry);
}
export function showsSupportPressure(s){
 const screen=s.directorCard?.screen;
 if(!screen||s.viewRig?.eyes||/(?:完全挡住|完全遮住|始终被遮|出口.*空着|未能看见|没[有出]*来)/.test(screen.change||''))return false;
 const text=[screen.subject,screen.change].join(' ');
 return /车轮|轮底|脚底|脚掌|压点|受压端|压下|压出|压低/.test(text)&&/板|坡|桥|接缝|过板|通过/.test(text);
}
