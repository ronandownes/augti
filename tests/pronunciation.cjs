// Run with node tests/pronunciation.cjs. No dependencies or network required.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const script = html.split('<script>').pop().split('</script>')[0];
new Function(script); // Parse all the app code without starting a browser.

// The lesson-audio workflow also evaluates this section without a DOM.
const data = script.slice(script.indexOf('const dialogs='), script.indexOf('const topics='));
const animals = script.split('\n').filter(l => /^const (lines|whole)=/.test(l)).join('\n');
const {lines, whole, dialogs, ltSplits, pronunciationText} = new Function(
  animals + '\n' + data + '\nreturn {lines, whole, dialogs, ltSplits, pronunciationText}'
)();
const lessons = [lines, ...dialogs].flat();
const phrases = [...lessons, ...whole, ['Ant katės.']];
for (const [phrase] of phrases) {
  const split = ltSplits.get(phrase);
  assert.equal(split?.replaceAll('·', ''), phrase, 'Check syllables for ' + phrase);
  const phonics = pronunciationText(phrase);
  assert.ok(phonics, 'Add a pronunciation for ' + phrase);
  const words = split.match(/[\p{L}·0-9]+/gu);
  const cues = phonics.match(/[a-z-]+/gi);
  assert.equal(words.length, cues.length, phrase);
  words.forEach((word, i) => {
    const parts = cues[i].split('-');
    if (!/^\d+$/.test(word)) assert.equal(parts.length, word.split('·').length, word);
    if (parts.length > 1) assert.equal(parts.filter(p => /^[A-Z]+$/.test(p)).length, 1, word);
  });
}
assert.equal(pronunciationText('Aš mokausi lietuviškai.'), 'ahsh MOH-kow-sih lyeh-TU-vish-kye.');
assert.equal(pronunciationText('Mokausi, mokausi!'), 'MOH-kow-sih, MOH-kow-sih!');
assert.match(pronunciationText('Ar turi skėtį?'), /tu-RIH/);
assert.match(pronunciationText(dialogs[9][4][0]), /TU-rih/);
console.log('Checked', lessons.length, 'lesson lines and', phrases.length - lessons.length, 'practice items.');
