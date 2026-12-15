const SITE_CONFIG = window.SITE_CONFIG || {
  BASE: window.location.origin,
  PREFIX: "/ai"
};

function showTab(name){
  document.querySelectorAll('.tab').forEach(t=>t.classList.remove('active'));
  document.querySelectorAll('.nav button').forEach(b=>b.classList.remove('active'));
  document.getElementById('tab-'+name).classList.add('active');
  document.getElementById('nav-'+name).classList.add('active');
}

const KEY = () => localStorage.getItem("proxy_key");

async function api(path, body, method="POST"){
  const headers={"Content-Type":"application/json"};
  if(KEY())headers["Authorization"]="Bearer "+KEY();
  const res=await fetch(SITE_CONFIG.BASE+SITE_CONFIG.PREFIX+path,{
    method,headers,body:body?JSON.stringify(body):undefined
  });
  const txt=await res.text();
  let data;try{data=JSON.parse(txt)}catch(e){data={raw:txt}}
  return {ok:res.ok,status:res.status,data};
}

async function loadHealth(){
  const {ok,data}=await api("/health",null,"GET");
  const el=document.getElementById("upstreamBadge");
  if(!el)return;
  if(!ok){el.textContent="后端未连接";return}
  const active=(data.upstreams||[]).filter(u=>u.enabled&&u.has_key).map(u=>u.name);
  el.textContent="上游："+(active.join(", ")||"无");
}

async function loadBalance(){
  if(!KEY())return;
  const {ok,data}=await api("/auth/balance",null,"GET");
  if(ok){
    const el=document.getElementById("balanceInfo");
    if(el)el.textContent="余额："+Number(data.balance).toFixed(2)+" 元";
  }
}

async function loadModels(){
  const {ok,data}=await api("/v1/models",null,"GET");
  const sel=document.getElementById("chat_model");
  sel.innerHTML="";
  if(ok&&data.data){
    data.data.forEach(m=>{
      const o=document.createElement("option");
      o.value=m.id;
      o.textContent=m.id+"  ["+(m.owned_by||"")+"]";
      sel.appendChild(o);
    });
  }
}

async function doLogin(){
  const u=document.getElementById('lg_user').value,p=document.getElementById('lg_pass').value;
  const m=document.getElementById('lg_msg');
  const {ok,data}=await api("/auth/login",{username:u,password:p});
  if(ok&&data.api_key){
    localStorage.setItem("proxy_key",data.api_key);
    localStorage.setItem("proxy_user",data.username);
    m.className="msg ok";m.textContent="登录成功";
    refreshUI();
  }else{m.className="msg err";m.textContent=(data.detail&&typeof data.detail==="string")?data.detail:"登录失败"}
}

async function doRegister(){
  const u=document.getElementById('rg_user').value,e=document.getElementById('rg_email').value,p=document.getElementById('rg_pass').value;
  const m=document.getElementById('rg_msg');
  const {ok,data}=await api("/auth/register",{username:u,email:e,password:p});
  if(ok&&data.api_key){
    localStorage.setItem("proxy_key",data.api_key);
    localStorage.setItem("proxy_user",data.username);
    m.className="msg ok";m.textContent="注册成功，余额 "+Number(data.balance||0).toFixed(2)+" 元";
    refreshUI();
  }else{m.className="msg err";m.textContent=Array.isArray(data.detail)?data.detail.map(d=>d.msg).join("; "):((data.detail&&typeof data.detail==="string")?data.detail:"注册失败")}
}

async function doSignIn(){
  if(!KEY()){alert("请先登录");return}
  const {ok,data}=await api("/auth/signin");
  const el=document.getElementById("signinMsg");
  if(ok&&data.success){el.className="msg ok";el.textContent=data.message+"，余额 "+Number(data.balance).toFixed(2)+" 元";loadBalance()}
  else{el.className="msg err";el.textContent=data.message||"签到失败"}
}

async function loadKeys(){
  const {ok,data}=await api("/auth/keys",null,"GET");
  const tb=document.querySelector("#keyTable tbody");tb.innerHTML="";
  if(ok&&Array.isArray(data)){
    data.forEach(k=>{
      const tr=document.createElement("tr");
      tr.innerHTML=`<td>${k.prefix}</td><td>${k.name}</td><td>${k.is_active?"启用":"禁用"}</td><td>${k.created_at||""}</td><td><button class="btn danger" onclick="delKey(${k.id})">删除</button></td>`;
      tb.appendChild(tr);
    });
  }
}

async function fetchKey(){
  const {ok,data}=await api("/auth/keys");
  if(ok&&data.api_key){
    localStorage.setItem("proxy_key",data.api_key);
    document.getElementById("keyBox").style.display="block";
    document.getElementById("keyBox").textContent=data.api_key;
    loadKeys();
  }
}

async function delKey(id){
  await api("/auth/keys/"+id,null,"DELETE");
  loadKeys();
}

async function loadUsage(){
  const {ok,data}=await api("/auth/usage?limit=50",null,"GET");
  const tb=document.querySelector("#usageTable tbody");tb.innerHTML="";
  if(ok&&Array.isArray(data)){
    data.forEach(u=>{
      const tr=document.createElement("tr");
      tr.innerHTML=`<td>${u.created_at||""}</td><td>${u.model}</td><td>${u.total_tokens}</td><td>${Number(u.cost).toFixed(6)}</td>`;
      tb.appendChild(tr);
    });
  }
}

function logout(){
  localStorage.removeItem("proxy_key");localStorage.removeItem("proxy_user");refreshUI();
}

function refreshUI(){
  const k=KEY(),u=localStorage.getItem("proxy_user");
  const ui=document.getElementById("userInfo");
  if(ui)ui.textContent=u?(u+"（已登录）"):"未登录";
  ["keys","usage","chat"].forEach(t=>{
    const el=document.getElementById("nav-"+t);
    if(el)el.style.display=k?"inline-block":"none";
  });
  if(!k){
    showTab("login");
    const kb=document.getElementById("keyBox");if(kb)kb.style.display="none";
    const bi=document.getElementById("balanceInfo");if(bi)bi.textContent="余额：0.00 元";
  }else{
    const kb=document.getElementById("keyBox");
    if(kb){kb.style.display="block";kb.textContent=k}
    loadKeys();loadBalance();
  }
}

async function doChat(){
  const k=KEY();if(!k){alert("请先登录");return}
  const model=document.getElementById("chat_model").value;
  const content=document.getElementById("chat_msg").value;
  const effort=document.getElementById("chat_effort").value;
  const out=document.getElementById("chat_res"),msg=document.getElementById("chat_msg_out");
  msg.className="msg";msg.textContent="请求中…";out.textContent="";
  const body={model,messages:[{role:"user",content}]};
  if(effort)body.reasoning_effort=effort;
  const {ok,status,data}=await api("/v1/chat/completions",body);
  out.textContent=JSON.stringify(data,null,2);
  if(ok){msg.className="msg ok";msg.textContent="成功";loadBalance();loadUsage()}
  else{
    msg.className="msg err";
    const d=data.detail;
    msg.textContent="失败 HTTP "+status+"："+(typeof d==="string"?d:JSON.stringify(d));
  }
}

refreshUI();loadHealth();loadModels();