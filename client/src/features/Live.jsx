import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { io } from 'socket.io-client'
import { useAuth } from './auth/AuthContext.jsx'
import { apiRequest } from './auth/api.js'

const Live=createContext(null)
export function LiveProvider({children}){
  const {user,refresh}=useAuth()
  const [socket,set]=useState(null)
  const [online,mark]=useState(false)
  useEffect(()=>{
    if(!user || user.role==='admin'||user.tutorLocked)return
    const s=io({transports:['websocket'],autoConnect:false,forceNew:true})
    const changed=event=>window.dispatchEvent(new CustomEvent('edu:change',{detail:event}))
    s.on('connect',()=>{mark(true);changed('connect')})
    s.on('disconnect',reason=>{mark(false);if(reason==='io server disconnect')refresh()})
    s.on('connect_error',()=>{
      mark(false)
      if(!s.active)refresh()
    })
    for(const event of ['posts:changed','connection:changed','teaching:changed','proposal:changed','token:changed']){
      s.on(event,()=>changed(event))
    }
    set(s)
    const start=window.setTimeout(()=>s.connect(),0)
    return ()=>{window.clearTimeout(start);s.removeAllListeners();s.disconnect();set(null);mark(false)}
  },[user?.id,user?.role,user?.tutorLocked,refresh])
  return <Live.Provider value={{socket,online}}>{children}</Live.Provider>
}

export function LiveStatus(){
  const {socket,online}=useContext(Live)
  return online?<p role="status">Đã kết nối trực tuyến</p>:<p role="alert">Mất kết nối trực tuyến. <button onClick={()=>socket?.connect()}>Kết nối lại</button></p>
}

export function Messages({record,path,user,onSelect}){
  const {socket,online}=useContext(Live)
  const [items,setItems]=useState([])
  const [error,report]=useState('')
  const [ready,mark]=useState(false)
  const [retry,bump]=useState(0)
  const [draft,edit]=useState('')
  const [sending,lock]=useState(false)
  const [status,hint]=useState('')
  const key=useRef(null)
  const cache=useRef(new Map())
  const cursor=useRef(0)
  const ingest=useRef(null)
  const id=record._id
  useEffect(()=>{
    if(!online||!socket)return
    const control=new AbortController()
    let reading=false,target=cursor.current
    function merge(m){
      if(m.connectionId!==id||control.signal.aborted)return
      target=Math.max(target,m.sequence)
      if(!cache.current.has(m.sequence))cache.current.set(m.sequence,m)
      while(cache.current.has(cursor.current+1))cursor.current++
      setItems([...cache.current.values()].filter(x=>x.sequence<=cursor.current).sort((a,b)=>a.sequence-b.sequence))
      if(target>cursor.current&&!reading)void history()
    }
    async function history(){
      if(reading)return
      reading=true
      try{
        while(cursor.current<target){
          const before=cursor.current
          const response=await apiRequest(path+'/messages?after='+before,{signal:control.signal,headers:{'x-active-role':user.role}})
          if(control.signal.aborted)return
          response.items.forEach(merge)
          if(cursor.current===before) throw Error('Thiếu một phần lịch sử.')
        }
        mark(true)
      }catch(e){if(!control.signal.aborted)report(e.message)}
      finally{reading=false}
    }
    ingest.current=merge
    socket.on('message:created',merge)
    report('')
    socket.timeout(8000).emit('connection:join',{connectionId:id,afterSequence:cursor.current},(err,res)=>{
      if(control.signal.aborted)return
      if(err||!res?.ok)return report(res?.error||'Không thể vào phòng.')
      target=Math.max(target,res.sequence)
      void history()
    })
    return ()=>{
      control.abort()
      socket.off('message:created',merge)
      if(socket.connected)socket.emit('connection:leave',id)
      mark(false)
    }
  },[socket,online,id,path,user.role,retry])
  async function send(e){
    e.preventDefault()
    if(!socket?.connected||!ready||sending)return
    key.current??=crypto.randomUUID()
    lock(true);hint('Đang gửi…')
    try{
      const res=await socket.timeout(8000).emitWithAck('message:send',{connectionId:id,requestId:key.current,text:draft})
      if(!res.ok)throw Error(res.error)
      ingest.current(res.message)
      key.current=null
      edit('');hint('Đã gửi')
    }catch(e){hint((e.message==='operation has timed out'||e.message==='socket has been disconnected'?'Chưa nhận được xác nhận từ máy chủ.':e.message)+' · Bấm Gửi để thử lại.')}finally{lock(false)}
  }
  return <>
    <div className="pair-chat__messages" aria-live="polite">
      {error&&<p role="alert">{error} <button onClick={()=>bump(n=>n+1)}>Thử lại</button></p>}
      {online&&!ready&&!error&&<p>Đang đồng bộ…</p>}
      {ready&&!items.length&&<p>Chưa có tin nhắn.</p>}
      {items.map(m=><div key={m._id} className="chat-message"><strong>{m.senderId===user.id?'Bạn':'Đối phương'}</strong>
        {m.mime?<a download href={path+'/files/'+m._id}>Tải tệp · {m.mime}</a>:<><p>{m.text}</p><button type="button" className="text-link" onClick={()=>onSelect(m)}>Chọn làm chứng cứ</button></>}</div>)}
    </div>
    {record.status!=='closed'&&<form className="pair-chat__composer" onSubmit={send}>
      <div><input name="text" aria-label="Tin nhắn" value={draft} onChange={e=>{edit(e.target.value);key.current=null;hint('')}} required maxLength={1000} disabled={sending}/>
        <button disabled={!online||!ready||sending} className="button button--secondary">Gửi</button></div>
      <small role="status">{status}</small>
    </form>}
  </>
}
