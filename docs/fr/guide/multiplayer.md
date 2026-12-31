# Multijoueur

`@gwenjs/input` supporte jusqu'à 4 joueurs locaux. Chaque joueur dispose d'une instance `PlayerInput` indépendante avec sa propre pile de contextes, ses overrides de bindings et son assignation de périphériques.

## Configuration

Définissez le nombre de joueurs dans la config du plugin :

```ts
// gwen.config.ts
import { defineConfig } from '@gwenjs/app'
import input from '@gwenjs/input/module'
import { GameplayContext } from './src/contexts'

export default defineConfig({
  modules: [
    input({
      players: 2, // 1 à 4 joueurs
      contexts: { gameplay: GameplayContext },
      defaultActiveContexts: ['gameplay'],
    }),
  ],
})
```

## Accéder à PlayerInput

### usePlayer(index)

```ts
import { usePlayer } from '@gwenjs/input'

const p1 = usePlayer(0)   // joueur 1
const p2 = usePlayer(1)   // joueur 2
```

### Via InputService

```ts
import { useInput } from '@gwenjs/input'

const input = useInput()
const p1 = input.player(0)
const p2 = input.player(1)

// Raccourci pour le joueur 0, lu dans onUpdate
onUpdate(() => {
  const jump = input.action(Jump)  // équivalent à input.player(0).action(Jump)
})
```

### Via l'injection du moteur

```ts
const p1 = engine.inject('player:0')
const p2 = engine.inject('player:1')
```

## Actions par joueur

Passez l'index du joueur comme second argument à `useAction()` :

```ts
import { useAction } from '@gwenjs/input'

onUpdate(() => {
  const p1Jump = useAction(Jump, 0)   // joueur 0
  const p2Jump = useAction(Jump, 1)   // joueur 1
})
```

## Contextes par joueur

Chaque joueur maintient sa propre pile de contextes :

```ts
const p1 = usePlayer(0)
const p2 = usePlayer(1)

// Le joueur 1 est dans le menu de pause, le joueur 2 continue de jouer
p1.activateContext('menu')
// Les contextes de p2 ne sont pas affectés
```

## Manettes

Une manette fait bouger un seul joueur :

1. le joueur assigné à son slot avec le type `"gamepad"` ;
2. sinon le joueur 0, quand il a ce slot.

| Au départ | Type | Slot |
|---|---|---|
| Joueur 0 | `"keyboard+mouse"` | 0 |
| Joueur 1 | `"gamepad"` | 0 |
| Joueur 2 | `"gamepad"` | 1 |
| Joueur 3 | `"gamepad"` | 2 |

Avec un seul joueur, la première manette est donc au joueur 0. Avec deux joueurs, elle est au joueur 1, branchée ou non, et le joueur 0 joue au clavier. Pour la donner au joueur 0, écrivez `usePlayer(1).assignDevice('keyboard+mouse')`.

Pour deux personnes avec une manette chacune, `assignDevice()` donne les slots :

```ts
usePlayer(0).assignDevice('gamepad', 0)
usePlayer(1).assignDevice('gamepad', 1)
```

Quand deux joueurs ont le type `"gamepad"` et le même slot, le dernier assigné lit la manette, et l'autre n'en lit aucune. Un build de dev prévient. Quand le dernier quitte le slot, la manette revient à l'autre.

Une manette peut changer de main pendant qu'un bouton est tenu. Ce n'est pas un appui du nouveau joueur tant que le bouton n'a pas été relâché une fois. Les autres boutons d'un composite comptent tout de suite. Un bouton dans un [`AllOf`](./interactions.md#allof) compte tout de suite : là, c'est la source de la liaison qui attend. Les actions de l'ancien joueur se terminent, sans `isJustReleased`, comme à la fermeture d'un contexte. Un `Toggle` est de nouveau éteint. Une manette débranchée reste à son joueur, et se lit comme si rien n'était enfoncé : là, un bouton tenu donne `isJustReleased`.

## Deux joueurs sur un clavier

Le clavier et la souris sont partagés : chaque joueur les lit, quel que soit son type. Écrivez un contexte par joueur, avec ses propres touches. Aucun contexte n'est actif au départ, et la scène en ouvre un pour chaque joueur :

```ts
// src/keyboard.ts
import { bind, Composite2D, defineAction, defineInputContext, Keys } from '@gwenjs/input'

export const Move = defineAction('Move', { type: 'axis2d' })

const wasd = Composite2D({ up: Keys.W, down: Keys.S, left: Keys.A, right: Keys.D })
const arrows = Composite2D({ up: Keys.ArrowUp, down: Keys.ArrowDown, left: Keys.ArrowLeft, right: Keys.ArrowRight })

export const LeftKeys = defineInputContext('left-keys', { priority: 0, bindings: [bind(Move, wasd)] })
export const RightKeys = defineInputContext('right-keys', { priority: 0, bindings: [bind(Move, arrows)] })
```

```ts
// gwen.config.ts
import { defineConfig } from '@gwenjs/app'
import input from '@gwenjs/input/module'
import { LeftKeys, RightKeys } from './src/keyboard'

const contexts = { 'left-keys': LeftKeys, 'right-keys': RightKeys }

export default defineConfig({
  modules: [input({ players: 2, contexts, defaultActiveContexts: [] })],
})
```

```ts
// src/scenes/duel.ts
import { defineScene } from '@gwenjs/core/scene'
import { usePlayer } from '@gwenjs/input'

export const Duel = defineScene('Duel', () => {
  usePlayer(0).activateContext('left-keys')
  usePlayer(1).activateContext('right-keys')
})
```

## forPlayers

Utilisez `forPlayers` pour enregistrer un système une fois par joueur sans dupliquer la logique :

```ts
// src/scenes/level.ts
import { defineScene, useSystem } from '@gwenjs/core/scene'
import { forPlayers } from '@gwenjs/input'
import { CameraSystem, MovementSystem } from '../systems'

export const Level = defineScene('Level', () => {
  for (const system of forPlayers(2, MovementSystem)) useSystem(system)
  for (const system of forPlayers(2, CameraSystem)) useSystem(system)
})
```

`forPlayers(count, factory)` appelle `factory(0)`, `factory(1)`, …, `factory(count - 1)` et retourne les résultats sous forme de tableau.

## Rebinding par joueur

Chaque joueur peut avoir des overrides de bindings indépendants. Cela permet des schémas de contrôle personnalisés par joueur ou des profils d'accessibilité :

```ts
const p2 = usePlayer(1)

// Remapper Jump pour le joueur 2 sur une touche différente
p2.rebind(Jump, 0, Keys.Z)

// Appliquer un profil d'accessibilité nommé
p2.activateAccessibilityProfile('one-handed-left')
```

### Les noms dans un menu de contrôles

`getRemappableActions()` donne chaque binding avec un `displayName` à montrer au joueur :

```ts
for (const { name, bindings } of p2.getRemappableActions())
  for (const { displayName } of bindings) addRow(name, displayName) // "Jump", "Left Shift"
```

| Source | Nom |
|--------|-----|
| `Keys.W`, `Keys.Digit1`, `Keys.Semicolon` | `W`, `1`, `;` |
| `Keys.Space`, `Keys.ArrowUp`, `Keys.ShiftLeft`, `Keys.PageUp` | `Space`, `Up Arrow`, `Left Shift`, `Page Up` |
| `Keys.Numpad0`, `Keys.NumpadAdd` | `Numpad 0`, `Numpad +` |
| `MouseButton.Left`, `MouseWheel()` | `Left Button (Mouse)`, `Mouse Wheel` |
| `GamepadButtons.South`, `GamepadButtons.DPadUp` | `South (Gamepad)`, `DPad Up (Gamepad)` |
| `GamepadStick.Left`, `GamepadStick.LeftX` | `Left Stick (Gamepad)`, `Left Stick X (Gamepad)` |
| `GyroAxis.RotationRate`, `MotionGesture.Shake()` | `Gyro Rotation Rate`, `Shake` |
| `Composite2D({ up: Keys.W, down: Keys.S, left: Keys.A, right: Keys.D })` | `W / S / A / D` |

Les noms sont en anglais. Les touches de ce tableau portent leur nom d'un clavier américain. Un code est une place sur le clavier, et ce qu'il y a à cette place dépend du clavier du joueur. Avec la disposition française AZERTY :

| Navigateur | `Keys.W` | `Keys.Semicolon` | `Keys.M` | `Keys.Digit1` |
|------------|-----|-----|-----|-----|
| Chrome, Edge, Opera | `Z` | `M` | `,` | `1` |
| Firefox, Safari | `W` | `;` | `M` | `1` |

- Chrome, Edge et Opera donnent le caractère que la touche écrit sans Maj : une lettre, affichée en majuscule, ou un signe. `ß` reste tel quel, car JavaScript en fait `SS`.
- Un chiffre reste un chiffre. Sur ce clavier, la touche 1 écrit `&` sans Maj, mais un joueur dit « la touche 1 ».
- La disposition est celle du système, pas ce qui est imprimé sur les touches. Pour une disposition qui n'écrit aucune lettre latine, comme le russe, le navigateur donne les lettres d'une autre disposition du système qui en écrit, s'il y en a une.
- Le navigateur demande une page HTTPS ou `localhost`. Pour un jeu dans une iframe d'un autre site, ce site doit écrire `<iframe allow="keyboard-map">`. Sinon, les noms sont ceux d'un clavier américain.
- Le navigateur répond juste après le démarrage du plugin. Un menu ouvert avant la réponse affiche les noms d'un clavier américain. Appelez `getRemappableActions()` à chaque ouverture du menu : ne gardez pas les noms.
- La disposition est lue une seule fois. Un joueur qui la change pendant le jeu voit les nouveaux noms après un rechargement.
- Une touche qui n'est pas dans `Keys` affiche son code quand le navigateur n'en dit rien.

## Persister les bindings

Utilisez `exportBindings` et `importBindings` pour sauvegarder et restaurer les réglages par joueur :

```ts
// Sauvegarder les bindings du joueur 0 dans le localStorage
const snapshot = p1.exportBindings()
localStorage.setItem('bindings-p0', JSON.stringify(snapshot))

// Restaurer au prochain démarrage. Avec le module, appelez `importBindings()` dans le jeu : voir
// plus bas. Sans lui, `InputPlugin` prend les touches sauvées
await engine.use(InputPlugin({
  initialBindings: [JSON.parse(localStorage.getItem('bindings-p0') ?? 'null')],
}))
```

Le joueur peut tenir une touche pendant que le jeu charge ou remet à zéro les bindings. Ce n'est pas un appui de l'action qui la reçoit : voir [`resetBindings()`](/fr/api/player-input#resetbindings).

### Prévenir le joueur de ce qui a été laissé de côté

Un fichier sauvé peut être ancien ou abîmé. `importBindings()` applique ce qu'il peut et rend le reste, pour un écran de réglages. `initialBindings` avertit seulement dans la console : appelez `importBindings()` quand le jeu veut la liste.

```ts
import type { BindingImportIssue, PlayerInput } from '@gwenjs/input'

function restoreKeys(player: PlayerInput, tell: (text: string) => void): void {
  const saved = localStorage.getItem('bindings-p0')
  if (saved === null) return // premier démarrage : rien à restaurer, et rien à dire

  let file
  try {
    file = JSON.parse(saved)
  } catch {
    // un texte qui n'est pas du JSON : `file` reste undefined, et la raison est 'not-a-snapshot'
  }
  for (const issue of player.importBindings(file)) tell(describe(issue))
}

function describe(issue: BindingImportIssue): string {
  switch (issue.reason) {
    // Le fichier est refusé en entier : aucune touche ne change.
    case 'unsupported-version':
      return 'Vos touches viennent d’une autre version du jeu. Elles ne sont pas restaurées.'
    case 'not-a-snapshot':
      return 'Vos touches sauvées sont illisibles. Elles ne sont pas restaurées.'
    // Certaines touches seulement : les autres sont restaurées.
    case 'unknown-action':
      return `Le jeu n’a plus l’action ${issue.actionId}.`
    case 'unknown-binding':
      return `Une touche sauvée de ${issue.actionId} est pour une partie du jeu qui n’existe plus.`
    case 'incomplete-entry':
      return `Une touche sauvée de ${issue.actionId ?? 'une action'} est abîmée. Elle revient à sa valeur par défaut.`
    case 'unreadable-source':
    case 'wrong-axes':
      return `Une touche de ${issue.actionId} revient à sa valeur par défaut.`
  }
}
```

Le `switch` n'a pas de `default` : TypeScript montre l'endroit à changer si une raison est ajoutée.

Consultez [`PlayerInput`](/fr/api/player-input) pour l'API complète de rebinding.
