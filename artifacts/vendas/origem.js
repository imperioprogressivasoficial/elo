/* De onde a pessoa chegou: o link do anúncio (utm_source) ou o site anterior. Vai junto no cadastro e no pedido. */
(function(){try{
  var q=new URLSearchParams(location.search),u=q.get('utm_source')||(q.get('fbclid')?'facebook':q.get('gclid')?'google':q.get('ttclid')?'tiktok':'');
  if(!u&&document.referrer){var h=new URL(document.referrer).hostname;if(h!==location.hostname)u=h.replace(/^(www|m|l|lm)\./,'').split('.')[0];}
  if(u)localStorage.setItem('elo.origem',u.toLowerCase().slice(0,40));
}catch(e){}})();
