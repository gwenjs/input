# Hooks

Le package dit au jeu ce qui se passe par des hooks. Écoutez avec `useHook()` dans une scène, un système ou un acteur : l'écoute finit avec lui.

| Hook | Arguments | Quand |
|---|---|---|
| `input:deviceChanged` | `type`, `event`, `slot`, `player` | Une manette se connecte ou se déconnecte. |
| `input:contextActivated` | `name`, `priority` | `activateContext()` est appelé, même pour un contexte ouvert. Pas pour ceux qui sont ouverts dès le départ. |
| `input:contextDeactivated` | `name` | `deactivateContext()` est appelé, même pour un contexte fermé, ou la scène qui l'a ouvert finit. |
| `input:bindingChanged` | `player`, `action`, `index` | `rebind()` change une liaison, ou `resetBinding()` redonne celle par défaut. Pas `resetBindings()`, `importBindings()` ni `activateAccessibilityProfile()`. |
| `input:recordingState` | `state` | Un enregistrement démarre (`'started'`) ou s'arrête (`'stopped'`). Une lecture reçoit `play()` (`'playing'`), `pause()` (`'paused'`) ou `stop()` (`'stopped'`). Pour sa fin, utilisez `playback.onComplete()`. L'option `recording` lance sa lecture avant la première scène : aucune scène ne l'entend. |

Les deux hooks des contextes ne disent pas de quel joueur il s'agit.

## input:deviceChanged

| Argument | Valeur |
|---|---|
| `type` | `'gamepad'` : aucun autre périphérique n'est annoncé aujourd'hui. |
| `event` | `'connected'` ou `'disconnected'`. |
| `slot` | L'emplacement de la manette, à partir de 0. |
| `player` | Le joueur à qui [appartient cette manette](/fr/guide/multiplayer#manettes), ou `undefined` si elle n'est à personne. |

Un navigateur n'annonce les manettes à la page qu'après un premier appui sur un bouton de l'une d'elles. Le build d'un jeu qui n'utilise pas de manette n'a pas ce code : ce hook ne dit alors rien.

## Mettre en pause quand une manette est débranchée

Une manette débranchée appartient toujours à son joueur, et rien ne la remplace : c'est au jeu de se mettre en pause. Le niveau garde les emplacements qui ont perdu la manette d'un joueur, et ouvre une scène modale jusqu'à ce que chacun ait de nouveau une manette :

```ts
// src/scenes/level.ts
import { useHook } from '@gwenjs/core'
import { defineScene, useScenes } from '@gwenjs/core/scene'

export const Level = defineScene('Level', () => {
  const scenes = useScenes()
  const missing = new Set<number>()
  useHook('input:deviceChanged', (_type, event, slot, player) => {
    if (event === 'connected') missing.delete(slot)
    else if (player !== undefined) missing.add(slot)
    if (missing.size > 0) scenes.push('Pause')
    else scenes.close('Pause')
  })
})
```

```ts
// src/scenes/pause.ts
import { defineScene } from '@gwenjs/core/scene'

export const Pause = defineScene('Pause', () => {
  // Affichez ici « rebranchez la manette ».
}, { overlay: 'modal' })
```

Le niveau entend le hook pendant que la pause le couvre. Une scène `keepAlive` qui dort ne l'entend pas : appelez `missing.clear()` dans son `onEnter()`.

La pause attend la manette, même quand son joueur continue au clavier après `assignDevice('keyboard+mouse')`. Le jeu doit alors retirer l'emplacement de `missing`, et fermer la pause quand il n'y reste aucun emplacement.

Avec un seul joueur, la première manette appartient au joueur 0, même s'il joue au clavier : la débrancher met aussi le jeu en pause.
