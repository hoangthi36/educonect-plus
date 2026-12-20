import { Server } from 'socket.io'
import User from './models/User.js'
import { rolesOf } from './utils/safeUser.js'
import { ensure, collection } from './services/domain.js'
import { getConnection, sendMessage } from './services/connections.js'

async function identity(socket) {
  const req=socket.request
  const session=await new Promise((resolve,reject)=>req.sessionStore.get(req.sessionID,(err,s)=>err?reject(err):resolve(s)))
  ensure(session?.userId && new Date(session.cookie.expires)>new Date(),401)
  const user=await User.findById(session.userId)
  ensure(user?.accountStatus==='active' && (session.version??0)===user.sessionVersion,401)
  const role=session.activeRole??user.role
  ensure(rolesOf(user).includes(role)&&['parent','tutor'].includes(role)&&!(role==='tutor'&&user.tutorIncidents.length>=4),403)
  ensure(!socket.data.id || (socket.data.id===user.id && socket.data.role===role),401)
  socket.data.id=user.id
  socket.data.role=role
  return {authUser:user,activeRole:role}
}

export async function attachRealtime(server,app,config) {
  await collection('messages').createIndex({connectionId:1,sequence:1},{unique:true})
  const io=new Server(server,{serveClient:false,transports:['websocket'],maxHttpBufferSize:16384,
    allowRequest:(req,done)=>done(null,req.headers.origin===config.appOrigin)})
  io.engine.use(app.locals.session)
  io.use(async(socket,next)=>{
    try{ await identity(socket); next() } catch { next(new Error('Phiên không còn hợp lệ.')) }
  })
  async function deliver(socket,event,payload){
    try{
      const req=await identity(socket)
      if(event==='message:created'){
        const c=await getConnection({...req,params:{id:payload.connectionId}})
        ensure(['chat','confirmed'].includes(c.status),403)
      }
      if(event==='message:created'&&!socket.rooms.has('pair:'+payload.connectionId))return
      socket.emit(event,payload)
    }catch{socket.disconnect(true)}
  }
  function broadcast(c,event,payload){
    for(const socket of io.sockets.sockets.values()){
      if(event==='message:created'&&!socket.rooms.has('pair:'+c._id)) continue
      if(event==='token:changed'&&socket.data.role!=='tutor')continue
      if(c[socket.data.role+'Id']===socket.data.id) void deliver(socket,event,payload)
    }
  }
  function message(m){
    for(const socket of io.sockets.sockets.values()){
      if(socket.rooms.has('pair:'+m.connectionId))void deliver(socket,'message:created',m)
    }
  }
  function change(c,event='connection:changed'){
    broadcast(c,event,{connectionId:c._id,version:c.version,status:c.status})
    if(event==='connection:changed')broadcast(c,'token:changed',{reference:c._id,version:c.version})
  }
  function revoke(id,sessionId){
    for(const s of io.sockets.sockets.values()){
      if((id&&s.data.id===id)||(sessionId&&s.request.sessionID===sessionId))s.disconnect(true)
    }
  }
  app.locals.realtime={change,message,revoke,postsChanged:()=>io.emit('posts:changed')}
  io.on('connection',socket=>{
    let joinVersion=0
    const timer=setInterval(()=>identity(socket).catch(()=>socket.disconnect(true)),30000)
    socket.on('disconnect',()=>clearInterval(timer))
    let count=0,start=Date.now()
    function on(event,work){
      socket.on(event,async(data,ack)=>{
        if(typeof ack!=='function')return
        try{
          if(Date.now()-start>10000){start=Date.now();count=0}
          ensure(++count<=50,429,'Thao tác quá nhanh.')
          const version=event==='connection:join'?++joinVersion:joinVersion
          const actor=await identity(socket)
          ensure(typeof data?.connectionId==='string',400)
          const req={...actor,params:{id:data.connectionId},version}
          const result=await work(req,data)
          ack({ok:true,...result})
        } catch(e){
          ack({ok:false,status:e.status??500,code:e.code??'INVALID',error:e.status?e.message:'Không thể xử lý yêu cầu.'})
          if(e.status===401)socket.disconnect(true)
        }
      })
    }
    on('connection:join',async(req,{afterSequence})=>{
      ensure(Number.isSafeInteger(afterSequence)&&afterSequence>=0,400)
      const c=await getConnection(req)
      ensure(['chat','confirmed','closed'].includes(c.status),403,'Chat đang khóa.')
      ensure(req.version===joinVersion&&socket.connected)
      for(const room of socket.rooms) if(room.startsWith('pair:'))socket.leave(room)
      await socket.join('pair:'+c._id)
      const latest=await getConnection(req)
      ensure(req.version===joinVersion&&socket.connected)
      return {sequence:latest.messageCount??0,version:latest.version}
    })
    socket.on('connection:leave',id=>{if(typeof id==='string'){joinVersion++;socket.leave('pair:'+id)}})
    on('message:send',async(req,data)=>{
      ensure(Object.keys(data).every(k=>['text','connectionId','requestId'].includes(k)),400)
      ensure(socket.rooms.has('pair:'+data.connectionId),403)
      const m=await sendMessage({...req,body:{text:data.text,requestId:data.requestId}})
      message(m)
      return {messageId:m._id,sequence:m.sequence,createdAt:m.sentAt,message:m}
    })
  })
  return io
}
