// Yalnız kapsam ölçülürken (npm run test:coverage) köprüye ön yüklenir (test dosyası değil).
// Testler köprüyü normalde sert kapatır (child.kill); öyle ölen süreç kapsam verisini yazamaz ve
// bridge/server/*.mjs olduğundan az test edilmiş görünür. Test bağlantıyı kesince köprü düzgün çıkar.
process.on('disconnect', () => process.exit(0));
