// How cards look. The rules are in js/game.js.
export const THEMES = {
  green: { css: 'ibadah', name: 'IBADAH', meaning: 'Worship', icon: '☾', label: 'Green' },
  blue: { css: 'ilm', name: 'ILM', meaning: 'Knowledge', icon: '✦', label: 'Blue' },
  amber: { css: 'akhlaq', name: 'AKHLAQ', meaning: 'Character', icon: '❋', label: 'Amber' },
  purple: { css: 'ummah', name: 'UMMAH', meaning: 'Community', icon: '◎', label: 'Purple' },
};
export const WILD = { css: 'wild', name: 'WILD', meaning: 'Any colour', icon: '✧', label: 'Wild' };

export const SPECIALS = {
  SABR: { icon: '⊘', hint: 'Skip', rule: 'The next player loses their turn.' },
  UKHUWWAH: { icon: '⇄', hint: 'Reverse', rule: 'The direction of play reverses.' },
  UJIAN: { icon: '+2', hint: 'Draw 2', rule: 'The next player draws 2 cards and loses their turn.' },
  ILM: { icon: '?', hint: 'Challenge', rule: 'An opponent answers an Islamic knowledge question.' },
  AMANAH: { icon: '⚖', hint: 'Challenge', rule: 'An opponent responds to an ethical scenario.' },
  TABAYYUN: { icon: '⌕', hint: 'Challenge', rule: 'An opponent decides if a statement is true, false or needs checking.' },
  TAKAFUL: { icon: '∞', hint: 'Together', rule: 'You and an opponent both answer. If either is wrong, the opponent draws 2.' },
  HIJRAH: { icon: '➤', hint: 'Pick colour', rule: 'Choose the next colour.' },
  FITNAH: { icon: '+4', hint: 'Pick colour', rule: 'Choose the next colour. The next player draws 4 and loses their turn. Only allowed when you have no card of the current colour.' },
};

export const themeOf = card => THEMES[card?.color] || WILD;
export const cardName = card => card.type === 'number' ? themeOf(card).label + ' ' + card.value
  : card.type === 'wild' ? card.value : themeOf(card).label + ' ' + card.value;
