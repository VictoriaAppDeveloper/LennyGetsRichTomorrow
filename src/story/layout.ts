/** Версия «страница манги»: панели в рамках на бумаге, лёгкие подписи. Основная; старый полноэкранный вид — `?layout=full`. */
export const PAGE = new URLSearchParams(location.search).get('layout') !== 'full'
