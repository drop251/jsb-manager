'use strict';
// A bibliographic match is a research lead, not a validation decision.
// No write access, external requests or automatic publication.
const data=require('./science-sources-v1.json');
const {authorize}=require('./platform-permissions.cjs');
const sources=new Map(data.sources.map(s=>[s.id,Object.freeze({...s,topics:Object.freeze([...s.topics])})]));
function findScienceSources(actor,topic){
 if(!authorize(actor,'catalogue','import'))return {ok:false,status:403};
 if(typeof topic!=='string'||!topic||topic.length>80)return {ok:false,status:400};
 return {ok:true,status:200,assessment:'research-leads-only',sources:[...sources.values()].filter(s=>s.topics.includes(topic))};
}
function describeEvidence(actor,id){
 if(!authorize(actor,'catalogue','import'))return {ok:false,status:403};
 const source=sources.get(id);
 return source?{ok:true,status:200,source}:{ok:false,status:404};
}
module.exports=Object.freeze({findScienceSources,describeEvidence});
