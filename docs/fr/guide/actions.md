# Actions

Les actions sont l'abstraction centrale de `@gwenjs/input`. Au lieu de vérifier des codes de touches bruts dans votre logique de jeu, vous définissez des actions nommées et les associez à des sources d'entrée dans des contextes. Cela découple la logique de jeu des contrôles physiques et permet le rebinding à l'exécution.

## defineAction

```ts
function defineAction<T extends ActionType>(
  name: string,
  config: { type: T }
): ActionRef<T>
```

Crée une référence d'action typée dont l'identité est son nom.

```ts
import { defineAction } from '@gwenjs/input'

export const Jump     = defineAction('Jump',     { type: 'button' })
export const Throttle = defineAction('Throttle', { type: 'axis1d' })
export const Move     = defineAction('Move',     { type: 'axis2d' })
```

### ActionType

| Type      | Forme de la valeur                   | Cas d'usage                       |
|-----------|--------------------------------------|-----------------------------------|
| `button`  | `ButtonActionState`                  | Sauter, tirer, confirmer, annuler |
| `axis1d`  | `Axis1DActionState` — `value: number` | Accélérateur, frein, molette     |
| `axis2d`  | `Axis2DActionState` — `value: {x,y}` | Déplacement, visée, caméra       |

### ActionRef

Chaque appel à `defineAction` retourne un `ActionRef<T>` :

```ts
interface ActionRef<T extends ActionType> {
  readonly id: string     // le nom : c'est l'identité de l'action
  readonly name: string   // utilisé dans la sortie de debug et la sérialisation
  readonly type: T        // type littéral préservé pour l'inférence TypeScript complète
}
```

Exportez les objets `ActionRef` depuis un module partagé. Deux actions du même nom n'en font qu'une, et elles doivent avoir le même type : `input({ contexts })` refuse deux types.

## bind

```ts
function bind<T extends ActionType>(
  action: ActionRef<T>,
  source: BindingSource,
  options?: BindingOptions
): BindingEntry
```

Crée une entrée de binding qui associe une action à une source d'entrée, avec optionnellement des processeurs et des interactions.

```ts
import { bind } from '@gwenjs/input'
import { Keys, GamepadButtons, GamepadStick } from '@gwenjs/input/constants'
import { DeadZone, Smooth } from '@gwenjs/input/processors'
import { Hold } from '@gwenjs/input/interactions'

bind(Jump, Keys.Space)
bind(Jump, GamepadButtons.South)
bind(Move, GamepadStick.Left, { processors: [DeadZone(0.15), Smooth(0.08)] })
bind(Sprint, Keys.ShiftLeft, { interactions: [Hold({ holdTime: 0.1 })] })
```

### Types de BindingSource

| Source | Type | Donne | Exemple |
|--------|------|-------|---------|
| Touche clavier | `string` | bouton | `Keys.Space`, `'KeyW'`, `'ArrowUp'` |
| Bouton souris | `string` | bouton | `MouseButton.Left`, `Middle`, `Right`, `Back`, `Forward` |
| Bouton manette | `number` | bouton | `GamepadButtons.South` (0), `GamepadButtons.East` (1) |
| Stick de manette | `string` | deux axes | `GamepadStick.Left`, `GamepadStick.Right` |
| Un axe d'un stick de manette | `string` | un axe | `GamepadStick.LeftX`, `LeftY`, `RightX`, `RightY` |
| Composite 2D | `CompositeSource` | deux axes | `Composite2D({ up, down, left, right })` |
| Composite 1D | `Composite1DSource` | un axe | `Composite({ negative, positive })` |
| Delta souris | `MouseDeltaSource` | deux axes | `MouseDelta()` |
| Endroit d'un clic | `MousePositionSource` | deux axes | `MousePressPosition(MouseButton.Right)`, `MouseReleasePosition(MouseButton.Right)` |
| Molette souris | `MouseWheelSource` | un axe | `MouseWheel()` |
| Geste tactile | `GestureSource` | bouton | `TouchGesture.Tap()`, `TouchGesture.Swipe()` |
| Geste à deux doigts | `GestureSource` | un axe | `TouchGesture.Pinch()`, `TouchGesture.Rotate()` |
| Bouton à l'écran | `VirtualSource` | bouton | `VirtualButton('id')` |
| Joystick à l'écran | `VirtualSource` | deux axes | `VirtualJoystick('id')` |
| Un axe d'un joystick à l'écran | `VirtualSource` | un axe | `VirtualJoystick('id', { axis: 'x' })` |
| Axe gyroscope | `string` | un axe | `GyroAxis.Roll`, `GyroAxis.Pitch`, `GyroAxis.Yaw` |
| Vitesse de rotation | `string` | deux axes | `GyroAxis.RotationRate` |
| Geste de mouvement | `GestureSource` | bouton | `MotionGesture.Shake()`, `MotionGesture.Tilt({ axis: 'roll', degrees: 30 })` |

Une touche du clavier est un `KeyboardEvent.code`, pas la lettre : `Keys.Q` vaut `'KeyQ'`. Un build de développement refuse `bind(Left, 'Q')` et dit d'écrire `KeyQ`. C'est pareil pour `Composite`, `Composite2D` et `AllOf`. Un code absent de `Keys` marche aussi, comme `'IntlBackslash'`. Un mot que GWEN ne connaît pas passe donc sans message : vérifiez l'orthographe de `'Jumpp'`, ou écrivez `Keys.…`.

Créez une source avec sa fonction : elle voit une faute dans le nom d'une option. `TouchGesture.Tap({ finger: 2 })` est une erreur de type, car l'option est `fingers`. Dans `bind()`, un objet écrit à la main peut cacher une telle faute.

Un nombre seul est toujours un bouton de manette : `bind(Attack, 0)` répond à `GamepadButtons.South`, jamais à un clic. Pour la souris, écrivez `bind(Attack, MouseButton.Left)`.

Une action `axis1d` prend une source d'un axe, ou un bouton (0 ou 1). Une action `axis2d` prend une source de deux axes. Une autre source est une erreur de type, dans `bind()` et dans `defineInputSchema()`. Le chargement de `gwen.config.ts` et un build de développement la refusent aussi, avec l'action, la source et ce qu'il faut lier :

```ts
bind(Steer, VirtualJoystick('stick', { axis: 'x' })) // gauche ou droite, de -1 à 1
bind(Steer, GamepadStick.LeftX)                      // et non GamepadStick.Left
bind(Move, Composite2D({ up, down, left, right }))   // et non Keys.W
```

`axis: 'x'` est la part horizontale du joystick : en diagonale, elle est sous 1.

### La valeur d'un axe

Plusieurs sources peuvent commander une même action d'axe : WASD, les flèches et un stick.

- Une touche, un bouton, un stick, un joystick à l'écran et l'angle de l'appareil (`GyroAxis.Roll`, `Pitch`, `Yaw`) sont des **positions**. La plus forte de chaque sens compte. D et la flèche droite donnent 1, pas 2. Gauche et droite donnent 0.
- `MouseDelta`, `MouseWheel`, `TouchGesture.Pinch`, `TouchGesture.Rotate` et `GyroAxis.RotationRate` sont des **quantités** : de combien quelque chose a bougé, ou sa vitesse. Elles s'additionnent, et s'ajoutent aux positions.

Une touche, un bouton, un stick ou un joystick à l'écran va de -1 à 1. Les autres ont leur unité : des pixels du jeu pour la souris, des pixels de la page pour le pincement, un cran pour la molette, des radians pour une rotation, des degrés pour un angle, et des degrés par seconde pour `RotationRate`. Ramenez-les à votre échelle avec `Scale()`. La valeur n'est pas coupée : `Scale(2)` sur un stick donne jusqu'à 2. Ajoutez `Clamp(-1, 1)` pour garder une source dans les limites.

Haut et droite au clavier donnent `{ x: 1, y: -1 }`, plus long que 1. `Normalize()` lui donne la longueur d'une seule direction. Il agit sur une source à la fois : haut sur WASD avec droite sur les flèches reste plus long que 1.

### Gestes de mouvement

```ts
bind(Undo, MotionGesture.Shake())                                // 15 m/s² ou votre { threshold }
bind(LeanRight, MotionGesture.Tilt({ axis: 'roll', degrees: 30 }))
bind(LeanLeft, MotionGesture.Tilt({ axis: 'roll', degrees: -30 }))
bind(LookUp, MotionGesture.Tilt({ axis: 'pitch', degrees: 20 })) // le haut de l'écran se lève
```

- **Shake** se déclenche quand l'accélération, sans la gravité, dépasse le seuil. L'action reste pressée jusqu'à 300 ms de calme : une secousse compte une fois. Un appareil qui ne donne pas l'accélération sans la gravité laisse l'action au repos, et un build de développement le dit dans la console : liez aussi un bouton.
- **Tilt** est pressé au-delà de l'angle et relâché à 80 % de cet angle (24° pour 30°). Le zéro est un téléphone posé à plat : appelez `useGyroscope().calibrate()` pour faire de la position actuelle le zéro, surtout avant un tilt `pitch`. Un `roll` va de -90° à 90° : ne calibrez pas un téléphone couché sur le côté. Dans cette position, un tilt `pitch` garde l'état qu'il avait. Il a le lissage du gyroscope. Il suit l'écran en portrait et en paysage si le navigateur donne `screen.orientation` ; sinon, il lit comme en portrait.
- Sur iOS, appelez d'abord [`requestMotionPermission()`](/fr/api/input-service#requestmotionpermission) depuis un tap. Sans cela, les deux restent au repos.

### BindingOptions

| Option | Type | Description |
|--------|------|-------------|
| `processors` | `ProcessorDescriptor[]` | Transforment la valeur brute avant qu'elle n'atteigne l'état de l'action. Ex : `DeadZone(0.15)`, `Smooth(0.1)`, `Invert()`, `Scale(2)`, `Clamp(-1, 1)`, `Normalize()`. |
| `interactions` | `InteractionDescriptor[]` | Contrôlent le déclenchement de `isJustTriggered`/`isJustReleased`. Ex : `Hold({ holdTime: 0.3 })`, `Tap({ maxDuration: 0.2 })`, `DoubleTap()`, `Toggle()`, `Repeat({ interval: 0.1 })`. |

## defineInputSchema (recommandé)

Pour la plupart des jeux, co-localisez les définitions d'actions avec leurs bindings grâce à `defineInputSchema` :

```ts
import { defineInputSchema, Composite2D } from '@gwenjs/input'
import { Keys, GamepadButtons, GamepadStick } from '@gwenjs/input/constants'
import { DeadZone, Smooth } from '@gwenjs/input/processors'

export const { actions, context: GameplayContext } = defineInputSchema('gameplay', {
  priority: 0,
  actions: {
    Jump: {
      type: 'button',
      bindings: [Keys.Space, GamepadButtons.South],
    },
    Move: {
      type: 'axis2d',
      bindings: [
        Composite2D({ up: Keys.W, down: Keys.S, left: Keys.A, right: Keys.D }),
        { source: GamepadStick.Left, processors: [DeadZone(0.15), Smooth(0.08)] },
      ],
    },
  },
})

// actions.Jump : ActionRef<'button'>  ✅
// actions.Move : ActionRef<'axis2d'>  ✅
```

## Lire l'état d'une action

```ts
import { useAction } from '@gwenjs/input'
import { actions } from './actions'

onUpdate(() => {
  const jump = useAction(actions.Jump) // ButtonActionState
  const move = useAction(actions.Move) // Axis2DActionState

  if (jump.isJustTriggered) { /* premier frame où l'action se déclenche */ }
  if (jump.isPressed)        { /* chaque frame tant que maintenu */ }
  if (jump.isJustReleased)   { /* premier frame après relâchement */ }
  console.log(jump.holdTime)  // secondes maintenu

  console.log(move.value.x, move.value.y) // traité
  console.log(move.rawValue)              // avant processeurs
  console.log(move.magnitude)             // longueur euclidienne
})
```

## Boutons maintenus pendant un changement de scène

Quand la pile de scènes change (scène remplacée, overlay ouvert ou fermé, `back()`), un bouton maintenu à ce moment n'est pas un appui pour la suite. L'option du plugin `lockHeldOnSceneChange` règle ce comportement. Le plugin ne la lit que dans un jeu avec des scènes.

```ts
// gwen.config.ts
import { defineConfig } from '@gwenjs/app'
import input from '@gwenjs/input/module'

export default defineConfig({
  modules: [input({ lockHeldOnSceneChange: 'actions' })],
})
```

| Valeur | Effet |
|--------|-------|
| `true` ou `'actions'` (défaut) | Toute action bouton enfoncée au moment du changement se lit non appuyée (`isPressed`, `isJustTriggered` et `isJustReleased` à `false`) jusqu'à ce que sa source soit relâchée puis appuyée de nouveau. Quel que soit le binding : touche, bouton de souris ou bouton de manette. Chaque touche tenue d'un composite attend seule, jusqu'à être relâchée une fois, et les autres touches agissent : avec D tenue, W démarre l'action tout de suite ; avec A et D tenues, D ne démarre rien quand A est relâchée. Tous les contextes enregistrés sont couverts, actifs ou non. Les actions axe gardent leur valeur ; avec `Smooth`, celles d'un contexte qui s'ouvre de nouveau partent de 0. Les lectures brutes des périphériques (`useKeyboard`, `useMouse`, `useGamepad`) ne changent pas. |
| `'all'` | Pareil, et toute touche du clavier ou tout bouton de souris enfoncé se lit au repos (`useKeyboard().isPressed`, `useMouse().isButtonPressed`, et toute action liée à eux, axes compris) jusqu'à relâchement puis nouvel appui. La répétition automatique du système ne déverrouille pas ; une perte de focus de la fenêtre lève le verrou. Clavier et souris seulement : les lectures brutes de la manette, le tactile et les contrôles virtuels ne sont pas verrouillés. Effet de bord : un axe de déplacement maintenu en passant une porte vaut 0 jusqu'au prochain appui de sa touche. |
| `false` | Rien n'est verrouillé : un bouton maintenu pendant le changement se lit appuyé dans la scène suivante. Dans un contexte ouvert par une scène, un bouton relâché pendant que la scène était couverte ou endormie est au repos quand la scène revient, sans `isJustReleased`, sauf s'il est de nouveau enfoncé. Un contexte que le jeu ouvre à la main demande quand même le relâchement (voir [Contextes d'entrée](./contexts.md)). |

Exemple : sur la scène titre, le joueur appuie sur le bouton A de la manette (`GamepadButtons.South`) pour lancer la partie. Par défaut, une action `Fire` liée à `GamepadButtons.South` se lit non appuyée dans le niveau tant que A reste enfoncé ; elle se déclenche de nouveau, avec sa frame `isJustTriggered`, une fois A relâché puis appuyé. Il en va de même pour un overlay de pause ouvert puis fermé bouton maintenu. Mettez `lockHeldOnSceneChange: false` pour que le bouton maintenu continue de tirer pendant le changement.
