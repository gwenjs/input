# Contextes d'entrée

Les contextes d'entrée permettent de changer l'ensemble de bindings actifs à l'exécution sans modifier les systèmes. Un contexte gameplay, un contexte menu de pause et un contexte cinématique peuvent tous être enregistrés simultanément — seuls les contextes actifs sont évalués à chaque frame.

## defineInputContext

```ts
function defineInputContext(name: string, config: InputContextConfig): InputContextDef
```

Définit un ensemble nommé et priorisé de bindings d'actions.

```ts
import { defineInputContext, bind } from '@gwenjs/input'
import { Jump, Move, Confirm, Back } from './actions'
import { Keys, GamepadButtons } from '@gwenjs/input/constants'

export const GameplayContext = defineInputContext('gameplay', {
  priority: 0,
  bindings: [
    bind(Jump, Keys.Space),
    bind(Jump, GamepadButtons.South),
  ],
})

export const MenuContext = defineInputContext('menu', {
  priority: 10,  // prend ses touches au gameplay
  bindings: [
    bind(Confirm, Keys.Enter),
    bind(Back, Keys.Escape),
  ],
})
```

### InputContextConfig

| Champ | Type | Description |
|-------|------|-------------|
| `priority` | `number` | Un contexte actif prend ses entrées à ceux d'une priorité plus basse. Typique : gameplay = 0, menu = 10. |
| `bindings` | `BindingEntry[]` | Toutes les entrées de binding pour ce contexte, créées avec `bind()`. |

## Activer et désactiver les contextes

Utilisez `activateContext` et `deactivateContext` sur une instance de `PlayerInput` :

```ts
import { usePlayer } from '@gwenjs/input'

const player = usePlayer(0)

// En entrant dans le menu de pause
player.activateContext('menu')

// En quittant le menu de pause
player.deactivateContext('menu')
```

### Une touche maintenue quand un contexte s'ouvre ou se ferme

La touche qui ouvre ou ferme un menu agit une seule fois. Le joueur peut la garder enfoncée : elle ne fait rien dans le contexte suivant.

- Quand un contexte s'ouvre, une touche ou un bouton déjà enfoncé n'est pas un appui pour ses actions bouton. Elles se lisent au repos, sans front, jusqu'à ce qu'il soit relâché une fois. La touche Entrée qui ferme le menu ne fait donc pas sauter le héros. Un `ChordedWith` sur une telle action attend aussi le nouvel appui ; `AllOf` lit la touche elle-même. Une touche, un bouton ou un stick attend aussi quand son `AllOf` n'est pas encore rempli : voir [AllOf](./interactions.md#allof).
- Quand un contexte se ferme, ses actions s'arrêtent. Une touche relâchée plus tard ne donne pas de `isJustReleased` quand le contexte s'ouvre de nouveau. Ce qu'un `Toggle` a activé reste activé.
- Une action axe lit sa valeur tout de suite : un joueur qui tient encore D à la fermeture du menu marche de nouveau. Avec [`Smooth`](./interactions.md#smooth), elle repart de 0.

Un contexte qu'une scène ouvre à son démarrage suit `lockHeldOnSceneChange` : avec `false`, une touche maintenue est un appui pour lui, sauf si elle attend déjà son relâchement. Une touche enfoncée à la fermeture du contexte, et enfoncée à son ouverture, continue : `isPressed`, sans nouveau `isJustTriggered`. Voir [Boutons maintenus pendant un changement de scène](./actions.md#boutons-maintenus-pendant-un-changement-de-scene). Un contexte ouvert à la main demande toujours le relâchement. Chaque touche d'un composite compte, ou attend seule jusqu'à être relâchée une fois : une action bouton lit le composite des touches qui comptent.

## Priorité des contextes

Plusieurs contextes peuvent être actifs en même temps. Un contexte actif **prend** chaque entrée qu'il lie aux contextes actifs d'une `priority` plus basse : ils la lisent au repos, non appuyée ou 0. Toutes les autres entrées leur arrivent encore.

```
Touche :             Entrée   Échap     W A S D    Espace
                     ─────────────────────────────────────
dialog (20)          prend
menu (10)            repos    prend
gameplay (0)         repos    repos     lit        lit
```

- Une entrée est une touche, un bouton, un axe d'un stick ou un geste. Si le menu lie W, `Move` garde A, S, D et les flèches. S'il lie `GamepadStick.LeftX`, le jeu lit encore Y.
- Deux contextes de même priorité répondent tous les deux, comme deux actions d'un même contexte.
- Une action qui a une touche dans deux contextes répond aux deux touches.
- `AllOf` et `ChordedWith` sont des conditions : Ctrl+S dans le menu prend S tant que Ctrl est tenu, et ne prend jamais Ctrl. Si le joueur lâche Ctrl en premier, S compte de nouveau dans le jeu après son relâchement. Si le menu prend Ctrl, le Ctrl+S du jeu ne démarre pas. Avec `ChordedWith`, un `Tap` ou un `Release` du jeu peut démarrer seul quand un menu se ferme et avait la touche tenue de l'action nommée, si cette action a aussi une touche dans un autre contexte ouvert, ou un `ChordedWith` qui mène à une action du menu. Écrivez `AllOf` à la place : une liaison pour chaque touche de l'action nommée, ou un seul `AllOf` avec toutes les touches d'une chaîne. Ou donnez à l'action nommée toutes ses touches dans un seul contexte, et aucun `ChordedWith`.
- Les touches choisies avec `rebind()` comptent, pas celles qu'elles remplacent.
- L'action qui perd une touche tenue se termine comme si le joueur la lâchait, mais un `Tap` ou un `Release` ne démarre pas, et un `DoubleTap` ne compte pas cet appui. Quand le menu se ferme, la touche compte de nouveau après son relâchement, et une action qu'une autre touche tient continue. Quand une scène ferme le menu avec `lockHeldOnSceneChange: false`, la touche compte tout de suite. Ce qu'un `Toggle` a allumé reste allumé.
- Quand le joueur tient deux touches opposées d'un composite, comme A et D, et qu'un menu prend A, D n'est pas un appui d'une action bouton avant d'être relâchée une fois, sauf si une scène ouvre le menu avec `lockHeldOnSceneChange: false`. Avec un `ChordedWith` sur une action de ce menu, D attend même alors : écrivez `AllOf` avec la touche de cette action. Les autres touches agissent. Une action axe lit D tout de suite.
- Un contexte couvert par une modale ou endormi ne prend rien. Les lectures brutes (`usePointer()`, `useKeyboard()`) voient toujours toutes les entrées du jeu.

Un menu qui doit arrêter tout le jeu coupe aussi le contexte de jeu, avec `deactivateContext()`, ou s'ouvre dans une scène modale.

## Enregistrement des contextes

Les contextes sont déclarés une fois, par nom, dans `input({ contexts })` de `gwen.config.ts`. La clé est le nom du contexte : une autre clé, ou deux contextes du même nom, est une erreur qui les nomme. Un contexte est une donnée JSON : ses actions sont reconnues par leur nom.

### Dans gwen.config.ts

```ts
// gwen.config.ts
import { defineConfig } from '@gwenjs/app'
import input from '@gwenjs/input/module'
import { CutsceneContext, GameplayContext, MenuContext } from './src/contexts'

export default defineConfig({
  modules: [
    input({
      contexts: {
        gameplay: GameplayContext,
        menu: MenuContext,
        cutscene: CutsceneContext,
      },
      defaultActiveContexts: ['gameplay'],
    }),
  ],
})
```

`defaultActiveContexts` liste les contextes actifs dès la première frame. Si omis, tous les contextes déclarés sont actifs. Un nom absent de `contexts` est une erreur TypeScript, et le chargement de la config échoue sur `defaultActiveContexts.<i>`.

Écrivez-la dès que vous avez plus d'un contexte. Sans elle, un menu de priorité plus haute prendrait ses touches au jeu sans menu à l'écran : c'est donc une erreur. L'erreur nomme la touche, l'action et les deux contextes, et donne la ligne à écrire :

```
contexts.menu takes Enter from the action "Jump" of contexts.gameplay
write defaultActiveContexts: ["gameplay"]
```

Pour garder les deux actifs dès le départ, écrivez les deux noms. Le chargement de la config trouve cette faute, et `InputPlugin()` en développement. Un build de production ne la cherche pas. Tant que `contexts` a une autre faute, celle-ci attend : vous la voyez une fois l'autre corrigée.

Le chargement de la config contrôle aussi le type des autres options : les nombres de `gyro` et de `devOverlay`, le coin de `devOverlay`, et les contrôles virtuels de `touch`. L'erreur donne la place et ce qu'elle attend : `"modules.0.gyro.smoothing" expected a number, received string`. Toutes les fautes sont dans une seule erreur. `InputPlugin()` dans le code donne la même erreur en développement, pour `"gyro.smoothing"`. Un build de production ne contrôle que les joueurs, l'horloge, les contextes et les bindings.

### Contextes d'un paquet

Un paquet exporte ses contextes sous ses propres noms. Étalez-les à côté des vôtres : tous sont enregistrés.

```ts
import { controls } from 'my-kit' // { platformer: PlatformerContext }

input({
  contexts: { menu: MenuContext, ...controls },
  defaultActiveContexts: ['platformer'],
})
```

Écrivez vos contextes avant l'étalement. Si le paquet a aussi un `menu`, TypeScript signale alors que le vôtre est écrasé. Après l'étalement, le vôtre le remplace sans erreur, et un second paquet aussi : quand deux étalements ont la même clé, le dernier gagne. Un paquet donne donc à ses contextes des noms à lui, comme `platformer`, jamais `menu`.

Un paquet met aussi son nom devant celui de ses actions, comme `platformer:jump`. Deux actions du même nom et du même type n'en font qu'une, qui répond aux touches des contextes actifs. Avec deux types, c'est une erreur qui nomme l'action, les types et les contextes.

Un paquet qui appelle `input()` pour le jeu type ses options avec `InputModuleConfig`, de `@gwenjs/input/module`.

Aucun contexte n'est ajouté à l'exécution : déclarez-les tous, puis activez-les par joueur avec `player.activateContext(name)`.

## defineInputSchema pour les schémas multi-contextes

Lorsque vous souhaitez définir des actions avec leur contexte, utilisez `defineInputSchema`. C'est le pattern recommandé pour la plupart des jeux :

```ts
import { defineInputSchema, Composite2D } from '@gwenjs/input'
import { Keys, GamepadButtons, GamepadStick } from '@gwenjs/input/constants'

export const { actions: GameActions, context: GameplayContext } =
  defineInputSchema('gameplay', {
    priority: 0,
    actions: {
      Jump: { type: 'button', bindings: [Keys.Space, GamepadButtons.South] },
      Move: { type: 'axis2d', bindings: [
        Composite2D({ up: Keys.W, down: Keys.S, left: Keys.A, right: Keys.D }),
        GamepadStick.Left,
      ]},
    },
  })

export const { actions: MenuActions, context: MenuContext } =
  defineInputSchema('menu', {
    priority: 10,
    actions: {
      Confirm: { type: 'button', bindings: [Keys.Enter, GamepadButtons.South] },
      Back:    { type: 'button', bindings: [Keys.Escape, GamepadButtons.East] },
    },
  })
```

Enregistrez les deux contextes avec le plugin et activez-les selon les besoins.
