if(window===parent||!parent.pfBridge){
  location.replace('/');
}else{
  window.pfCloud=parent.pfBridge;
  document.body.classList.remove('hidden');
  await import('./app.js');
  await import('./pro.js');
  await import('./journal.js');
}
