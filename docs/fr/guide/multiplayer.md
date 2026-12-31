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
