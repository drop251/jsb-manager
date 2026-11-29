'use strict';
const {authorize}=require('../core/platform-permissions.cjs');
const {validatePedagogicalDetails}=require('../core/catalogue-details.cjs');
const {AGE,LEVELS}=require('../core/catalogue-workbook-contract.cjs');
const facetFields=discipline=>['subfamily','equipment','moment','format','sheetType','classification',...(discipline==='judo'?['opposition','pedagogicalRole']:['targetMuscles'])];
function createCatalogueReadService(pool){
 if(typeof pool?.query!=='function')throw TypeError('Pool requis');
 async function read(actor,discipline){
  if(!authorize(actor,'catalogue','read'))return {ok:false,status:403};
  if(!['judo','taiso'].includes(discipline))return {ok:false,status:400};
  // One SQL statement: a consistent published revision, never unpublished content.
  const r=await pool.query(`SELECT r.version,r.published_at,c.generation::text AS generation,
   EXISTS(SELECT 1 FROM jsb_catalogue.publications p WHERE p.discipline=r.discipline AND p.version=r.version) AS journaled,
   (SELECT count(*)::integer FROM jsb_catalogue.exercises e WHERE e.discipline=r.discipline AND e.version=r.version) AS count,
   COALESCE((SELECT json_agg(row_to_json(f) ORDER BY f.family) FROM
     (SELECT e.family,count(*)::integer AS count FROM jsb_catalogue.exercises e WHERE e.discipline=r.discipline AND e.version=r.version GROUP BY e.family) f),'[]'::json) AS families,
   COALESCE((SELECT json_agg(row_to_json(f) ORDER BY f.field,f.value) FROM
     (SELECT v.field,v.value,count(*)::integer AS count FROM jsb_catalogue.exercises e
      CROSS JOIN LATERAL jsonb_each_text(COALESCE(e.pedagogical_details,'{}'::jsonb)) v(field,value)
      WHERE e.discipline=r.discipline AND e.version=r.version AND v.field=ANY($2::text[])
        AND char_length(v.value) BETWEEN 1 AND 120 AND btrim(v.value)<>''
      GROUP BY v.field,v.value) f),'[]'::json) AS facets
   FROM jsb_catalogue.current_release c JOIN jsb_catalogue.releases r USING(discipline,version)
   WHERE c.discipline=$1`,[discipline,facetFields(discipline)]);
  const row=r.rows[0];
  return {ok:true,status:200,catalogue:row?{discipline,state:'published',version:row.version,generation:row.generation,journaled:row.journaled,publishedAt:Number(row.published_at),count:row.count,families:row.families,facets:row.facets}:{discipline,state:'unpublished',version:null,publishedAt:null,count:0,families:[]}};
 }
 async function search(actor,discipline,{version,query='',family='',offset=0,category='',level='',filters={},sort='name'}={}){
  if(!authorize(actor,'catalogue','read'))return {ok:false,status:403};
  if(!['judo','taiso'].includes(discipline)||typeof version!=='string'||!/^[A-Za-z0-9_.-]{1,80}$/.test(version)||typeof query!=='string'||query.length>120||typeof family!=='string'||family.length>120||!Number.isSafeInteger(offset)||offset<0||offset>100000||typeof category!=='string'||(category!==''&&!(discipline==='judo'?AGE:['Gym douce','Training']).includes(category))||typeof level!=='string'||(level!==''&&!LEVELS.includes(level))||!filters||typeof filters!=='object'||Array.isArray(filters)||Object.entries(filters).some(([field,value])=>!facetFields(discipline).includes(field)||typeof value!=='string'||!value.trim()||value.length>120)||!['name','family','level'].includes(sort))return {ok:false,status:400};
  // Literal substring search (no LIKE wildcards), stable ordering and bounded page size.
  // The requested version must still be current in the same statement.
  const r=await pool.query(`WITH current_version AS (
   SELECT version FROM jsb_catalogue.current_release WHERE discipline=$1 AND version=$2
  ), matched AS (
   SELECT e.reference,e.name,e.family,CASE e.pedagogical_details->>'level' WHEN 'Débutant' THEN 1 WHEN 'Intermédiaire' THEN 2 WHEN 'Expert' THEN 3 ELSE 4 END AS level_rank FROM jsb_catalogue.exercises e
   JOIN current_version c USING(version)
   WHERE e.discipline=$1 AND ($3='' OR strpos(lower(e.name),lower($3))>0 OR strpos(lower(e.reference),lower($3))>0)
   AND ($4='' OR e.family=$4)
   AND ($6='' OR EXISTS (SELECT 1 FROM unnest(string_to_array(CASE WHEN $1='judo' THEN e.pedagogical_details->>'ageCategory' ELSE e.pedagogical_details->>'subgroup' END,CASE WHEN $1='judo' THEN ';' ELSE ',' END)) AS token(value) WHERE btrim(token.value)=$6))
   AND ($7='' OR e.pedagogical_details->>'level'=$7)
   AND NOT EXISTS (SELECT 1 FROM jsonb_each_text($8::jsonb) f(field,value) WHERE e.pedagogical_details->>f.field IS DISTINCT FROM f.value)
  ), page AS (
   SELECT reference,name,family,level_rank FROM matched ORDER BY CASE WHEN $9='family' THEN lower(family) END,CASE WHEN $9='level' THEN level_rank END,lower(name),reference LIMIT 30 OFFSET $5
  )
  SELECT c.version,(SELECT count(*)::integer FROM matched) AS total,
   COALESCE((SELECT json_agg(json_build_object('reference',p.reference,'name',p.name,'family',p.family) ORDER BY CASE WHEN $9='family' THEN lower(p.family) END,CASE WHEN $9='level' THEN p.level_rank END,lower(p.name),p.reference) FROM page p),'[]'::json) AS items
  FROM current_version c`,[discipline,version,query.trim(),family,offset,category,level,JSON.stringify(filters),sort]);
  const row=r.rows[0];
  if(!row)return {ok:false,status:409};
  return {ok:true,status:200,results:{discipline,version:row.version,offset,total:row.total,items:row.items}};
 }
 async function detail(actor,discipline,{version,reference}={}){
  if(!authorize(actor,'catalogue','read'))return {ok:false,status:403};
  if(!['judo','taiso'].includes(discipline)||typeof version!=='string'||!/^[A-Za-z0-9_.-]{1,80}$/.test(version)||typeof reference!=='string'||!reference.trim()||reference.length>80)return {ok:false,status:400};
  const r=await pool.query(`SELECT c.version,e.reference,e.name,e.family,e.pedagogical_details
   FROM jsb_catalogue.current_release c LEFT JOIN jsb_catalogue.exercises e
   ON e.discipline=c.discipline AND e.version=c.version AND e.reference=$3
   WHERE c.discipline=$1 AND c.version=$2`,[discipline,version,reference]);
  const row=r.rows[0];
  if(!row)return {ok:false,status:409};
  if(row.reference===null)return {ok:false,status:404};
  const details=row.pedagogical_details===null?null:validatePedagogicalDetails(discipline,row.pedagogical_details);
  if(row.pedagogical_details!==null&&!details)return {ok:false,status:503};
  return {ok:true,status:200,exercise:{discipline,version:row.version,reference:row.reference,name:row.name,family:row.family,state:details?'complete':'summary',details}};
 }
 return Object.freeze({read,search,detail});
}
module.exports=Object.freeze({createCatalogueReadService});
