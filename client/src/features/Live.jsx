import { createContext, useContext, useEffect, useState } from 'react'
import { useAuth } from './auth/AuthContext.jsx'

const Live=createContext(null)
export function LiveProvider({children}){
  const {socket}=useAuth()
  const [online,mark]=useState(false)
  useEffect(()=>{
    if(!socket)return
    const connected=()=>mark(true)
    const offline=()=>mark(false)
    mark(socket.connected)
    socket.on('connect',connected)
    socket.on('disconnect',offline)
    socket.on('connect_error',offline)
    return ()=>{
      socket.off('connect',connected)
      socket.off('disconnect',offline)
      socket.off('connect_error',offline)
    }
  },[socket])
  return <Live.Provider value={{socket,online}}>{children}</Live.Provider>
}

export function LiveStatus(){
  const {socket,online}=useContext(Live)
  return online?<p role="status">Đã kết nối trực tuyến</p>:<p role="alert">Mất kết nối trực tuyến. <button onClick={()=>socket?.connect()}>Kết nối lại</button></p>
}
