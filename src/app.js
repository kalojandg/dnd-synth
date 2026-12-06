/**
 * Входната точка: сглобява модулите и държи състоянието на страницата.
 * Собственик: таск „integration" (последен — dependsOn всички останали).
 *
 * До тогава файлът е нарочно празен откъм поведение: index.html го зарежда, а jsdom
 * не изпълнява module скриптове, така че скелетът е безопасен за тестовете.
 */
export function bootstrap() {
  throw new Error('not implemented — виж synth-structure.md «Потокът на една сцена»');
}

if (typeof document !== 'undefined' && document.getElementById('scenes')) {
  // Докато integration таскът не го смени, страницата само показва, че скелетът е качен.
  document.getElementById('scenes').textContent = 'D&D Synth — скелет. Сцените идват.';
}
