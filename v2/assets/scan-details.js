// Mounted only by the existing admin monitor. All text uses textContent.
export function scanDetails(article,source) {
  if (!source) return
  const lang=document.documentElement.lang
  const t=(zh,tw,ja)=>/^ja/i.test(lang)?ja:/^zh-(?:TW|HK|Hant)/i.test(lang)?tw:zh
  const date=ms=>Number.isFinite(ms)&&ms>0
    ? new Date(ms).toLocaleString(lang,{dateStyle:'medium',timeStyle:'short'}) : '—'
  const note=(parts,warn=false)=>{
    const line=document.createElement('small')
    line.style.overflowWrap='anywhere'
    if(warn)line.className='attention'
    line.textContent=parts.filter(Boolean).join(' · ')
    article.append(line)
  }
  const reasons={
    timeout:t('超时','逾時','タイムアウト'),
    network:t('网络错误','網路錯誤','通信エラー'),
    short:t('响应不完整','回應不完整','応答が不完全'),
    size:t('响应过大','回應過大','応答サイズ超過'),
    unmatched:t('未解析出商品','未解析出商品','出品を解析できません'),
    challenge:t('访问验证页','存取驗證頁','アクセス確認画面'),
    format:t('页面格式异常','頁面格式異常','ページ形式エラー')
  }
  const values=(obj,labels={})=>Object.entries(obj||{}).map(([k,v])=>(labels[k]||k)+' × '+v).join(' / ')
  function detail(s,label){
    const codes=values(s.http)
    note([label+' '+date(s.checked),Number.isInteger(s.coverage)?s.coverage+' / 11':null,
      codes?'HTTP '+codes:null,s.retries?t('重试','重試','再試行')+' × '+s.retries:null])
    if(s.failures){
      note([t('连续失败','連續失敗','連続失敗')+' × '+s.failures,
        values(s.issues,reasons)||t('旧记录未保存原因','舊記錄未儲存原因','以前の記録に詳細なし')],true)
    }
  }
  const fallback=source.via==='backup'
  detail(source,fallback?t('备用查新','備用查新','予備取得'):t('最近尝试','最近嘗試','最終試行'))
  if(fallback && source.primary?.failures)
    detail(source.primary,t('主通道上次失败','主通道上次失敗','通常取得の失敗'))
}
