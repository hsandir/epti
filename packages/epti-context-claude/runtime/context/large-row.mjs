// Structural projection for a physical row too large for JSON.parse.
// Keep only identity and compaction metadata. Validate skipped values without retaining them.
const scalar = true;
const size = Symbol('string size');
const partFields = {type:scalar,text:size};
const controls = {
  type:scalar, subtype:scalar, event_kind:scalar, ordinal:scalar, source_seq:scalar,
  timestamp:scalar, sessionId:scalar, cwd:scalar, uuid:scalar, isSidechain:scalar,
  payload:{type:scalar,name:scalar,namespace:scalar,output:size,input:size,arguments:size,forked_from_id:scalar,source:{subagent:scalar},id:scalar,cwd:scalar,thread_id:scalar,latest_token_usage_record:{usage:{input_tokens:scalar}}},
  compactMetadata:{preTokens:scalar,postTokens:scalar,trigger:scalar},
};
const special = /["\\\u0000-\u001f]/g;
const atom = /[^\s,\]}]+/y;
const white = /[ \t\r\n]+/y;
const number = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/;
const invalid = () => { throw new SyntaxError('Invalid projected record'); };

export function projectLargeRow() {
  const decoder=new TextDecoder('utf-8',{fatal:true});
  const stack=[];
  let root, done=false, failed=false, token=null, raw='', capture=false, escape=false, hex=0;
  let counting=false, bytes=0, high=false, escaped='';
  function countText(text) {
    if (!counting || !text.length) return;
    bytes+=Buffer.byteLength(text);
    if (high && text.charCodeAt(0)>=0xdc00 && text.charCodeAt(0)<=0xdfff) bytes-=2;
    const last=text.charCodeAt(text.length-1);
    high=last>=0xd800 && last<=0xdbff;
  }
  function startValue() {
    const frame=stack.at(-1);
    if (!frame) { if (done) invalid(); done=true; return controls; }
    if (frame.state!=='value' && frame.state!=='firstValue') invalid();
    frame.state='after';
    return frame.arraySize ? partFields : frame.key;
  }
  function keep(value) {
    const frame=stack.at(-1);
    if (!frame) root=value;
    else if (frame.key && frame.object) frame.object[frame.name]=value;
  }
  function append(text) {
    if (!capture) return;
    if (raw.length+text.length>8192) {
      if (token==='key') {capture=false;raw='';return;}
      invalid();
    }
    raw+=text;
  }
  function endString() {
    const value=capture ? JSON.parse('"'+raw+'"') : null;
    if (token==='key') {
      const frame=stack.at(-1);
      frame.key=frame.select && value!==null && Object.hasOwn(frame.select,value) ? frame.select[value] : null;
      frame.name=value;
      if (frame.key && Object.hasOwn(frame.object,value)) invalid();
      frame.state='colon';
    } else if (counting) {keep({utf8_bytes:bytes});counting=false;}
    else if (capture) keep(value);
    token=null;raw='';
  }
  function endAtom() {
    if (!['true','false','null'].includes(raw) && !number.test(raw)) invalid();
    if (capture) keep(JSON.parse(raw));
    token=null;raw='';
  }
  function parse(text) {
    let i=0;
    while (i<text.length) {
      if (token==='string' || token==='key') {
        if (hex) {
          const c=text[i++];
          if (!/[0-9a-fA-F]/.test(c)) invalid();
          append(c);hex--;
          if (counting) {escaped+=c;if (!hex) countText(String.fromCharCode(parseInt(escaped,16)));}
          continue;
        }
        if (escape) {
          const c=text[i++];
          if (!'"\\/bfnrtu'.includes(c)) invalid();
          append(c);escape=false;if (c==='u') {hex=4;escaped='';}
          else if (counting) countText('x');
          continue;
        }
        special.lastIndex=i;
        const hit=special.exec(text);
        const run=text.slice(i,hit ? hit.index : text.length);
        countText(run);append(run);
        if (!hit) break;
        i=hit.index+1;
        if (hit[0]==='"') endString();
        else if (hit[0]==='\\') {append('\\');escape=true;}
        else invalid();
        continue;
      }
      if (token==='atom') {
        atom.lastIndex=i;
        const part=atom.exec(text);
        if (part) {
          if (raw.length+part[0].length>128) invalid();
          raw+=part[0];i=atom.lastIndex;
        }
        if (i===text.length) break;
        endAtom();continue;
      }
      white.lastIndex=i;
      if (white.test(text)) {i=white.lastIndex;continue;}
      const c=text[i++], frame=stack.at(-1);
      if (c==='}' || c===']') {
        if (!frame || frame.close!==c || !['after','firstKey','firstValue'].includes(frame.state)) invalid();
        stack.pop();
        const parent=stack.at(-1);
        if (parent?.arraySize && ['text','input_text','output_text'].includes(frame.object?.type) &&
            Number.isSafeInteger(frame.object.text?.utf8_bytes)) {
          parent.arraySize.utf8_bytes=(parent.arraySize.utf8_bytes??0)+frame.object.text.utf8_bytes;
        }
        continue;
      }
      if (c===',') {
        if (frame?.state!=='after') invalid();
        frame.state=frame.close==='}'?'key':'value';continue;
      }
      if (c===':') {
        if (frame?.state!=='colon') invalid();
        frame.state='value';continue;
      }
      if (frame?.state==='key' || frame?.state==='firstKey') {
        if (c!=='"') invalid();
        token='key';capture=Boolean(frame.select);continue;
      }
      const select=startValue();
      if (c==='{' || c==='[') {
        if (stack.length>=64) invalid();
        const object=select && c==='{' ? Object.create(null) : null;
        const arraySize=c==='[' && select===size ? {utf8_bytes:null} : null;
        if (select) keep(arraySize??object);
        stack.push({close:c==='{'?'}':']',state:c==='{'?'firstKey':'firstValue',
          arraySize,object,select:object && typeof select==='object' ? select : null,key:null});
      } else if (c==='"') {token='string';counting=select===size;bytes=0;high=false;capture=Boolean(select) && !counting;}
      else {token='atom';capture=Boolean(select);i--;}
    }
  }
  return {
    write(bytes) {
      if (!failed) try {parse(decoder.decode(bytes,{stream:true}));} catch {failed=true;}
    },
    finish() {
      if (failed) return null;
      try {
        parse(decoder.decode());
        if (token==='atom') endAtom();
        if (token || stack.length || !root || Object.hasOwn(root,'event_kind')) return null;
        return root;
      } catch { return null; }
    },
  };
}
