import { collection, ensure } from './domain.js'
import { applyTutorIncident } from './verification.js'
import User from '../models/User.js'

const day=86400000

// Compute from decisions, never increment a running total. Use the original decision clock.
export function incidentTotals(rows,role,asOf,existing=[]){
  const incidents=new Map()
  for(const row of rows){
    if(!row.decidedAt)continue
    for(const [index,item] of (row.items??[row]).entries()){
      const key=item.incidentId??row.original??row._id
      const date=item.incidentAt??row.decidedAt
      const record=incidents.get(key)??{id:key,at:date,points:0,days:0,stopped:false,confirmed:false}
      if(date<record.at)record.at=date
      incidents.set(key,record)
      if(!row.upheld||(row.verdicts?.[index]??row.verdict)!=='uphold')continue
      record.confirmed=true
      if(!item.policyId)continue
      if(item.points>record.points)Object.assign(record,{points:item.points,days:item.days,policyId:item.policyId})
      if(role==='tutor'&&item.reasonCode==='T02'&&item.stopped===true)record.stopped=true
    }
  }
  const counted=new Set(existing)
  let K=0,base=0
  for(const item of incidents.values()){
    if(item.points>0){
      counted.add(item.id)
      item.expiresAt=new Date(+item.at+item.days*day)
      if(asOf<item.expiresAt)base+=item.points
      if(item.stopped&&asOf<+item.at+90*day)K++
    }else counted.delete(item.id)
  }
  const summary=role==='tutor'
    ?{K,D:base+(K>=3?10:K===2?5:0),count:counted.size,locked:counted.size>=4}
    :{C:Math.max(0,100-base)}
  return {summary,incidents}
}

// Adapt item-level decisions to the UC10 scoring contract without rewriting history.
export function scoringCases(rows, role, asOf) {
  const separate = rows.filter(row => row && typeof row.upheld === 'boolean' && !row.primaryGroup)
  const { incidents } = incidentTotals(separate, role, asOf)
  const result = rows.filter(row => row && (row.primaryGroup || typeof row.upheld !== 'boolean'))
  for (const incident of incidents.values()) {
    if (!incident.confirmed || !incident.points) continue
    result.push({
      incidentId: incident.id, subjectRole: role, decision: 'confirmed', penaltyPoints: incident.points,
      durationDays: incident.days, effectiveAt: incident.at, decidedAt: incident.at,
      expiresAt: incident.expiresAt, countsTowardK: incident.stopped,
    })
  }
  return result
}

export async function impactOf(c,patch,session,commit){
  const {subjectAccountId:id,subjectRole:role}=c
  const filter={primaryGroup:{$exists:false},subjectAccountId:id,subjectRole:role,decidedAt:{$exists:true},_id:{$ne:c._id}}
  const rows=await collection('moderationCases').find(filter,{session,projection:{
    _id:1,decidedAt:1,original:1,items:1,upheld:1,verdicts:1,verdict:1,policyId:1,points:1,days:1
  }}).toArray()
  const existing=role==='tutor'?(await User.findById(id).select('tutorIncidents').session(session))?.tutorIncidents:undefined
  const now=new Date()
  const prior=incidentTotals([...rows,c],role,now,existing)
  const next=incidentTotals([...rows,{...c,...patch}],role,now,existing?.filter(key=>!prior.incidents.has(key)))
  // Include confirmed cases from the console in both previews without modifying their effects.
  const other=await collection('moderationCases').find({primaryGroup:{$exists:true},subjectAccountId:id,
    subjectRole:role,decision:'confirmed'},{session,projection:{incidentId:1,expiresAt:1,decidedAt:1,penaltyPoints:1,countsTowardK:1}}).toArray()
  const active=new Map(),stopped=new Set()
  for(const row of other){
    const key=row.incidentId??row._id
    if(row.expiresAt>now)active.set(key,Math.max(active.get(key)??0,row.penaltyPoints??0))
    if(row.countsTowardK&&now-row.decidedAt<90*day)stopped.add(key)
  }
  const penalty=[...active.values()].reduce((total,points)=>total+points,0)
  const surcharge=k=>k>=3?10:k===2?5:0
  for(const {summary} of [prior,next]){
    if(role==='parent')summary.C=Math.max(0,summary.C-penalty)
    else{
      summary.D+=penalty+surcharge(summary.K+stopped.size)-surcharge(summary.K)
      summary.K+=stopped.size
    }
  }
  const keys=new Set([c._id,...[...(c.items??[]),...(patch.items??[])].map(d=>d.incidentId??c._id)])
  const changes=[]
  for(const key of keys){
    const before=prior.incidents.get(key)
    const after=next.incidents.get(key)
    if(!before&&!after)continue
    changes.push({id:key,oldPoints:before?.points??0,points:after?.points??0,expiresAt:after?.expiresAt??null})
    if(!commit)continue
    // Serialize concurrent reviews affecting the same incident. Always advance its own revision.
    const effect=await collection('incidentEffects').findOne({_id:id+':'+key},{session})
    if(role==='tutor'&&(before?.points||after?.points||effect?.confirmed)){
      await applyTutorIncident(id,key,(effect?.revision??0)+1,Boolean(after?.points),session)
    }
  }
  return {before:prior.summary,after:next.summary,changes}
}

export async function bindIncidents(c,items,input,verdicts,decidedAt,session){
  const checked=[]
  for(const field of ['links','stopped'])if(input[field]!==undefined)ensure(Array.isArray(input[field])&&input[field].length===items.length,400)
  for(const [i,item] of items.entries()){
    const verdict=verdicts[i]
    const link=input.links?.[i]||(verdict==='duplicate'?input.original:null)
    const target=link==='own'?c._id:link||item.incidentId||c._id
    const stopped=input.stopped?.[i]===true
    ensure(typeof target==='string'&&target.length<=90,400)
    ensure(!stopped||(item.reasonCode==='T02'&&c.subjectRole==='tutor'&&verdict==='uphold'),400,'Chỉ áp dụng cho T02 có căn cứ.')
    let incidentAt=decidedAt
    let incidentId=target
    if(target==='separate'||target===c._id+'-'+i){
      incidentId=c._id+'-'+i
    }else if(target!==c._id){
      const original=await collection('moderationCases').findOne({
        _id:target,primaryGroup:{$exists:false},subjectRole:c.subjectRole,subjectAccountId:c.subjectAccountId,decidedAt:{$exists:true},
        $or:[{'items.incidentId':target},{'items.incidentId':{$exists:false}}],original:{$in:[null]}
      },{session})
      ensure(original&&(!link||original.status==='done'),409,'Kiểm tra mã vụ gốc, trạng thái và người bị phản ánh.')
      incidentAt=original.decidedAt
    }
    ensure(verdict!=='duplicate'||(incidentId!==c._id&&incidentId!==c._id+'-'+i),400,'Thiếu mã vụ gốc.')
    checked.push({...item,incidentId,incidentAt,stopped})
  }
  return checked
}

// Reports are paginated separately. Multiple items or reports can share an incident.
export async function incidentSummary(filter,period){
  const pipeline=[
    {$match:filter},
    {$unwind:{path:'$items',includeArrayIndex:'position',preserveNullAndEmptyArrays:true}},
    {$project:{
      incident:{$ifNull:['$items.incidentId','$original','$_id']},
      code:'$reasonCode',status:1,position:1,createdAt:1,
      at:{$ifNull:['$items.incidentAt','$decidedAt']},
      confirmed:{$and:[{$eq:['$upheld',true]},{$eq:[
        {$ifNull:[{$arrayElemAt:[{$ifNull:['$verdicts',[]]},{$ifNull:['$position',0]}]},'$verdict','uphold']},'uphold'
      ]}]}
    }},
    {$sort:{createdAt:1,_id:1,position:1}},
    {$group:{_id:'$incident',code:{$first:'$code'},at:{$min:'$at'},
      confirmed:{$max:'$confirmed'},waiting:{$max:{$eq:['$status','supplement']}}}},
    ...(filter.upheld?[{$match:{confirmed:true,...(period?{at:period}:{})}}]:[]),
    {$group:{_id:'$code',reports:{$sum:1},confirmed:{$sum:{$cond:['$confirmed',1,0]}},waiting:{$sum:{$cond:['$waiting',1,0]}}}},
    {$sort:{_id:1}}
  ]
  return collection('moderationCases').aggregate(pipeline).toArray()
}
