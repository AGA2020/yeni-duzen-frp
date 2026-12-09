export function mapActionTargetFor(id, actors, props) {
  if (!id) return null;
  const actor = actors.find((entry) => entry.id === id);
  if (actor) {
    if (actor.isMe || actor.side === 'enemy' || actor.alive === false || actor.hp === 0) return null;
    const label = actor.label || id;
    return { id, label, examples: [
      `${label} ile konuşup ne gördüğünü soruyorum.`,
      `${label} ile bir sonraki adımı planlıyorum.`
    ] };
  }
  const prop = props.find((entry) => entry.id === id);
  if (!prop || prop.kind === 'road' || prop.kind === 'floor') return null;
  const label = prop.label || id;
  if (prop.kind === 'door') {
    const handle = prop.open
      ? `“${label}” adlı kapıyı sessizce kapatmayı deniyorum.`
      : prop.locked
        ? `“${label}” adlı kapının anahtarını yakında arıyorum.`
        : `“${label}” adlı kapıyı sessizce açmayı deniyorum.`;
    return { id, label, examples: [
      handle,
      `“${label}” yakınında durup diğer taraftan ses geliyor mu diye dinliyorum.`
    ] };
  }
  return { id, label, examples: [
    `“${label}” üzerinde işe yarar bir ipucu arıyorum.`,
    prop.cover === 'half' || prop.cover === 'full'
      ? `“${label}” arkasına geçip siper alıyorum.`
      : `“${label}” çevresine bakıp onu nasıl kullanabileceğimi anlamaya çalışıyorum.`
  ] };
}

const mapActionWords = (value) => value.toLocaleLowerCase('tr').match(/[\p{L}\p{N}]+/gu)?.join(' ') || '';

export function withMapActionTarget(text, target) {
  if (!text || !target || text.startsWith('/')) return text;
  const labelWords = mapActionWords(target.label);
  if (labelWords && ` ${mapActionWords(text)} `.includes(` ${labelWords} `)) return text;
  return `Hamle hedefi ${target.label}.\n${text}`;
}
