import './styles.css';
import './book-options.css';
import { bookModel } from './screens/book-model';
import { eton } from './eton';
import type { Book } from './db';

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 600"><rect width="400" height="600" fill="#bfdac8"/><g fill="#262920" text-anchor="middle" font-family="Georgia,serif"><text x="200" y="65" font-size="12" letter-spacing="2">THE NEW YORK TIMES BESTSELLER</text><text x="200" y="138" font-size="33" letter-spacing="3">MASTERING</text><text x="200" y="177" font-size="17" letter-spacing="3">THE</text><text x="200" y="218" font-size="33" letter-spacing="3">MARKET</text><text x="200" y="260" font-size="33" letter-spacing="3">CYCLE</text><path d="M65 310h270" stroke="#48594c"/><text x="200" y="345" font-size="15" letter-spacing="2">GETTING THE ODDS ON</text><text x="200" y="368" font-size="15" letter-spacing="2">YOUR SIDE</text><path d="M65 395h270" stroke="#48594c"/><text x="200" y="460" font-size="26" letter-spacing="4">HOWARD</text><text x="200" y="493" font-size="26" letter-spacing="4">MARKS</text></g></svg>`;
const book: Book = { isbn13:'0000000000000', title:'Mastering the Market Cycle', author:'Howard Marks', cover:'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg), format:'hardcover', dims:{height:198,width:124,thickness:18.6}, lang:'eng', slug:'preview', source:'manual', scannedAt:'', exported:false };
const descriptions = [
  ['Gallery','The book takes the stage; the menu holds photos and visibility.'],
  ['Reading first','A smaller book gives the title and quotes more room.'],
  ['Editorial','A compact photo action sits beside the main action.'],
  ['Cover tools','A photo icon sits next to the book, with a separate hide control.'],
  ['Quiet stage','A soft stage groups the model and its controls.'],
];
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls='', text='') => { const x=document.createElement(tag); x.className=cls; x.textContent=text; return x; };
const button = (label:string, cls:string, click:()=>void) => { const b=el('button',cls,label); b.type='button'; b.addEventListener('click',click); return b; };
const cameraIcon='<svg aria-hidden="true" viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h3l1.5-2h7L17 7h3v12H4z"/><circle cx="12" cy="13" r="3.2"/></svg><span class="missing-dot"></span>';
const root=document.querySelector<HTMLElement>('#options')!;
const heading=el('header','options-intro');
heading.innerHTML='<p>Book page exploration</p><h1>Five quieter directions</h1><p>Compare layouts and tap the controls. Drag each book to turn it. These are previews with sample content.</p>';
const chooser=el('nav','option-nav'); chooser.setAttribute('aria-label','Choose a design');
const grid=el('main','option-grid');
root.append(heading,chooser,grid);
let current=0;
function choose(i:number) { current=i; document.querySelectorAll<HTMLElement>('.option').forEach((p,n)=>p.dataset.active=String(n===i)); chooser.querySelectorAll('button').forEach((b,n)=>b.setAttribute('aria-pressed',String(n===i))); }
for (let i=0;i<5;i++) {
 const [name, description]=descriptions[i];
 const wrap=el('article','option option-'+(i+1));
 const label=el('div','option-label'); label.append(el('span','number',String(i+1)),el('h2','',name));
 wrap.append(label,el('p','option-description',description));
 const phone=el('div','phone');
 const top=el('div','phone-header');
 top.append(button('‹','back',()=>{}));
 const etonHost=el('div','eton-slot preview-eton'); top.append(etonHost); eton(etonHost,()=>0,()=>false);
 const screen=el('div','phone-content');
 const stage=el('div','hero');
 const model=bookModel({...book});
 stage.append(model.element);
 const faceSheet=el('dialog','cover-sheet');
 const sheetTitle=el('h3','','Book photos');
 const close=button('Close','sheet-close',()=>faceSheet.close());
 const sheetTop=el('div','sheet-top'); sheetTop.append(sheetTitle,close);
 const sheetText=el('p','sheet-help','Add photos to complete your 3D book.');
 faceSheet.append(sheetTop,sheetText);
 for (const [label,state] of [['Front cover','Added'],['Spine','Add photo'],['Back cover','Add photo']]) {
   const row=button('', 'photo-row',()=>{ notice.textContent='Photo capture is available in the finished page.'; });
   row.append(el('span','',label),el('span','photo-state',state+'  ›')); faceSheet.append(row);
 }
 const notice=el('p','sheet-notice'); faceSheet.append(notice);
 const toggle=()=>{ const hidden=stage.classList.toggle('is-hidden'); show.textContent=hidden?'Show book':'Hide book'; };
 const show=button('Hide book','show-book',toggle);
 const showPhotos=()=>faceSheet.showModal();
 const menu=button('•••','menu-button',showPhotos); menu.setAttribute('aria-label','Book photos');
 const camera=button('','camera-button',showPhotos); camera.setAttribute('aria-label','Book photos, spine and back missing'); camera.innerHTML=cameraIcon;
 if (i===0 || i===4) { stage.append(menu); faceSheet.append(button('Hide book','sheet-hide',()=>{faceSheet.close();toggle()})); }
 if (i===1 || i===3) stage.append(camera);
 const id=el('div','identity'); id.append(el('h3','','Mastering the Market Cycle'),el('p','','Howard Marks'));
 const scan=button('Scan pages','scan',()=>{notice.textContent='Scan pages is available in the finished page.'; faceSheet.showModal();});
 const actions=el('div','actions'); actions.append(scan);
 if(i===2) {const p=button('','inline-photo',showPhotos); p.setAttribute('aria-label','Book photos, spine and back missing'); p.innerHTML=cameraIcon; actions.append(p);}
 const details=el('details','details'); details.innerHTML='<summary>Book details</summary><dl><div><dt>Publisher</dt><dd>Houghton Mifflin Harcourt</dd></div><div><dt>Pages</dt><dd>336</dd></div><div><dt>Dimensions</dt><dd>198 × 124 × 18.6 mm</dd></div></dl><button class="edit-preview">Edit details</button>';
 const quotes=el('section','quotes'); quotes.innerHTML='<h3>Saved quotes <span>2</span></h3><div class="quote"><small>Page 32</small><p>A saved passage will appear here, with its page number above.</p></div><div class="quote"><small>Page 86</small><p>Another saved passage will appear here.</p></div>';
 if(i===1){const row=el('div','compact-head'); row.append(stage,id); screen.append(row,show,actions,details,quotes);}
 else { screen.append(stage,show,id,actions,details,quotes); }
 phone.append(top,screen,faceSheet); wrap.append(phone); grid.append(wrap);
 chooser.append(button(String(i+1),'',()=>choose(i)));
}
choose(current);
