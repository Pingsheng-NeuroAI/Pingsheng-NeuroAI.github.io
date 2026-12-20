const puzzle = document.querySelector('.lears-puzzle');
const controls = puzzle.querySelector('.lears-operators');
const buttons = controls.querySelectorAll('button');
const symbol = puzzle.querySelector('[data-symbol]');
const result = puzzle.querySelector('output');
const exploration = puzzle.closest('figure').querySelector('[data-explore]');
const solution = puzzle.closest('figure').querySelector('[data-solution]');

// Exact values for 8 followed by the chosen operation and one third.
const answers = { '+': '25/3', '−': '23/3', '×': '8/3', '÷': '24' };

for (const button of buttons) {
  button.addEventListener('click', () => {
    const operator = button.dataset.op;
    for (const choice of buttons) {
      choice.setAttribute('aria-pressed', String(choice === button));
    }
    symbol.textContent = operator;
    result.textContent = `8 ${operator} ⅓ = ${answers[operator]}`;
    const solved = answers[operator] === '24';
    exploration.hidden = solved;
    solution.hidden = !solved;
  });
}

solution.hidden = true;
controls.hidden = false;
