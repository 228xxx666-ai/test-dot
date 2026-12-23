/** Minimal SVG element adapter for the production widget. Used only in
 * headless structural assertions (no claim about browser pixels/layout). */
import {createInstrument} from '../src/instruments.js';
export function damageSVG(){
 const registry={};
 const doc={createElementNS(_ns,tag){return new Element(tag);}};
 class Element{constructor(tag){this.tag=tag;this.children=[];this.attrib={};this.style={};this.dataset={};this.ownerDocument=doc;this.textContent='';}
  appendChild(e){this.children.push(e);e.parent=this;return e;}
  setAttribute(k,v){this.attrib[k]=v;if(k==='data-part')registry[v]=this;}
  removeAttribute(k){delete this.attrib[k];}
  querySelector(tag){for(const c of this.children){if(c.tag===tag)return c;const x=c.querySelector(tag);if(x)return x;}return null;}
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this);}
 }
 const host=new Element('div'),inst=createInstrument('damage',host);
 return (telem)=>{inst.update(telem);return Object.fromEntries(Object.entries(registry).map(([k,g])=>[k,{state:g.dataset.state,score:Number(g.dataset.damage),title:g.querySelector('title')?.textContent}]));};
}
