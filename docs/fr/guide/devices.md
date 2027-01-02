# Périphériques

`@gwenjs/input` fournit cinq classes de périphériques qui suivent l'état brut du matériel à chaque frame. Dans la plupart des cas, utilisez `useAction()` plutôt que de lire les périphériques directement — ceux-ci sont réservés aux accès d'échappatoire et aux cas avancés.

Sur cette page, une frame est un pas de la simulation : une exécution de `onUpdate`. Par défaut, un jeu fait 60 pas par seconde, quel que soit le rythme de l'écran : une image de l'écran exécute donc 0, 1 ou plusieurs frames. Avec `physicsHz: 0`, une frame est une image.

Accédez aux périphériques via `InputService` :

```ts
const input = useInput()
input.keyboard   // KeyboardDevice
input.mouse      // MouseDevice
input.gamepad    // GamepadDevice
input.touch      // TouchDevice
input.gyro       // GyroDevice
```

Ou via les composables dédiés : `useKeyboard()`, `useMouse()`, `useGamepad()`, `useTouch()`, `useGyroscope()`.

## KeyboardDevice

Suit l'état de chaque touche avec une machine à 4 états : `idle → justPressed → held → justReleased → idle`.

```ts
import { useKeyboard } from '@gwenjs/input'

const kb = useKeyboard()

kb.isJustPressed('Space')   // true uniquement sur le premier frame où la touche est enfoncée
kb.isPressed('KeyW')        // true tant qu'enfoncée (justPressed ou held)
kb.isHeld('ShiftLeft')      // true après le premier frame (exclut justPressed)
kb.isJustReleased('Escape') // true uniquement sur le premier frame après le relâchement
kb.getState('KeyA')         // 'idle' | 'justPressed' | 'held' | 'justReleased'
```

Une touche enfoncée puis relâchée entre deux frames n'est pas perdue. Dans cette frame, `isJustPressed` et `isJustReleased` sont tous deux `true`, `isPressed` est `false`, et `getState` dit `'justReleased'` (l'état est celui où la touche a fini). Lisez `isJustPressed` pour voir l'appui. Une touche relâchée puis enfoncée à nouveau entre deux frames lit `'justPressed'`, avec `isJustReleased` aussi `true`. Deux appuis entiers sur une touche avant la même frame comptent pour un : `isJustPressed` est `true` dans une seule frame. Exemple : une image se fige pendant 500 ms et le joueur appuie dix fois sur Espace pendant ce temps. Le jeu voit un seul appui. Une touche tenue pendant une perte de focus doit être enfoncée à nouveau : la répétition de l'OS qui suit n'est pas un appui.

Les codes de touches suivent la spécification [W3C KeyboardEvent.code](https://developer.mozilla.org/fr/docs/Web/API/KeyboardEvent/code). Utilisez les constantes `Keys` de `@gwenjs/input/constants` pour l'autocomplétion :

```ts
import { Keys } from '@gwenjs/input/constants'
// Keys.Space, Keys.W, Keys.ArrowUp, Keys.ShiftLeft, Keys.Enter, …
```

Le périphérique clavier enregistre un écouteur `blur` sur `window` et réinitialise tous les états lors de la perte de focus, évitant les touches bloquées.

Une touche tapée dans un champ de texte de la page (`<input>`, `<textarea>`, `<select>`, `contenteditable`) est pour le champ : un nom avec une espace ne fait pas sauter le héros. Son relâchement arrive toujours au jeu. Un `<button>` ne garde aucune touche : après un clic dessus, le héros continue de marcher. Pour donner les touches d'un champ au jeu, écrivez `data-gwen-input="on"` dessus.

Un champ garde le focus, et les touches, après que le joueur a fini. S'il reste sur la page, appelez alors `blur()` dessus.

Un navigateur clique sur le bouton qui a le focus quand le joueur appuie sur Espace ou Entrée. Si le jeu utilise ces touches, appelez `button.blur()` dans le clic du bouton.

## Le point du jeu sous le pointeur

`usePointer().position`, `useMouse().position` et la `position` d'un doigt sont des points du jeu. Ils sont dans les pixels CSS que donne `useScreen()`, depuis le coin en haut à gauche du jeu. C'est vrai où que soit le jeu dans la page, et quand son image est étirée. Il n'y a aucune option à régler.

- `delta` est dans les mêmes pixels. Dans un jeu de 640 pixels montré sur 320, un déplacement de 5 pixels de la page donne un `delta` de 10. Une caméra tournée à la souris tourne donc autant pour le même trajet sur l'image. C'est vrai aussi quand la souris est verrouillée. C'est le déplacement de la souris ou du doigt seul : un défilement de la page n'y ajoute rien.
- `screenX` et `screenY` de la souris restent en pixels de la page. De même pour les distances d'un tap, d'un swipe et d'un pincement, l'angle d'une rotation, et les contrôles virtuels : un geste demande la même chose aux doigts à toutes les tailles du jeu.
- L'option `canvas` de `InputPlugin()` sert à un canvas à vous, comme une carte à côté du jeu : les positions partent alors de son coin, en pixels de la page. Le canvas d'un renderer GWEN y est ignoré.
- Sans service d'écran dans le moteur, ou avec un service à vous sans `toGamePoint`, les positions sont en pixels de la page : depuis le coin de `canvas`, ou de la fenêtre.

## Un menu sur le jeu

Un clic ou un doigt sur un bouton d'un menu en HTML est pour le menu : le jeu ne le voit pas. La molette non plus. Il n'y a aucune option à régler.

- Cela vaut pour un `<button>`, un lien, `<input>`, `<select>`, `<textarea>`, `<label>`, `<summary>`, `<dialog>`, un élément `contenteditable`, et les rôles `button`, `menu` et `dialog`.
- Tout le reste, comme un score écrit sur le jeu, laisse passer le clic. Un `<div>` avec un `onclick` aussi, et un doigt ne lui donne alors pas de `click` : utilisez un `<button>`.
- Pour garder les clics d'un panneau entier, son fond et ses textes aussi, écrivez `data-gwen-input="off"` dessus :

```html
<div class="pause" data-gwen-input="off">
  <h2>Pause</h2>
  <button>Reprendre</button>
</div>
```

- Pour donner un bouton au jeu, comme une carte que le jeu joue lui-même, écrivez `data-gwen-input="on"` dessus, ou sur un élément qui l'entoure :

```html
<div class="hand" data-gwen-input="on">
  <button>Chevalier</button>
  <button>Dragon</button>
</div>
```

La marque la plus proche gagne. Seul le début compte : un appui dans le jeu qui finit sur un menu est relâché, et un doigt reste là où il a commencé jusqu'à ce qu'il se lève. La position de la souris continue de bouger au-dessus d'un menu : lisez un appui, pas la position seule.

Un navigateur peut ne pas donner de `click` à un deuxième doigt, quand le premier tient un stick virtuel par exemple. Pour un bouton utilisé pendant l'action, écoutez `pointerdown`, et appelez-y `event.preventDefault()` : sans cela, un bouton qui cache son menu laisse le clic tomber dans le jeu.

Quand le jeu lui-même est montré dans une fenêtre (`<dialog>` ou `role="dialog"`), écrivez `data-gwen-input="on"` sur l'élément qui entoure le jeu et ses textes, et `"off"` sur chaque menu dedans.

## MouseDevice

Suit l'état des boutons, la position du curseur, le delta de frame et la molette.

```ts
import { useMouse } from '@gwenjs/input'

const mouse = useMouse()

// Le point du jeu sous la souris, en pixels CSS du jeu
mouse.position.x
mouse.position.y
mouse.position.screenX   // dans la fenêtre, en pixels de la page
mouse.position.screenY

// Delta de frame en pixels du jeu (movementX/movementY accumulés, remis à zéro chaque frame)
mouse.delta.x
mouse.delta.y

// Molette (ticks accumulés cette frame, positif = défilement vers le bas)
mouse.wheel

// États des boutons (0 = gauche, 1 = milieu, 2 = droit)
mouse.isButtonJustPressed(0)
mouse.isButtonPressed(0)
mouse.isButtonJustReleased(0)
mouse.getButtonState(0)   // 'idle' | 'justPressed' | 'held' | 'justReleased'
```

Un bouton enfoncé puis relâché entre deux frames suit la même règle qu'une touche : `isButtonJustPressed(0)` et `isButtonJustReleased(0)` sont tous deux `true`, et `getButtonState(0)` dit `'justReleased'`.

Ces méthodes prennent le numéro du bouton ou `MouseButton.Left`, `Middle`, `Right`, `Back`, `Forward`. Une action ne prend que la seconde forme : `bind(Attack, MouseButton.Left)`. Un nombre seul dans `bind()` est un bouton de manette.

### L'endroit d'un clic

La souris peut bouger entre un clic et le pas qui le lit. `position` est alors l'endroit où elle est maintenant. Ces deux méthodes donnent l'endroit du clic, en pixels du jeu :

```ts
mouse.getPressPosition(MouseButton.Left)     // où il a été pressé pour la dernière fois
mouse.getReleasePosition(MouseButton.Left)   // où il a été relâché pour la dernière fois
```

Elles valent `0, 0` avant le premier clic. L'endroit de l'appui reste pendant un glisser : c'est là qu'il a commencé. Si un bouton est cliqué deux fois dans un pas, le dernier clic est gardé.

Un enregistrement ne contient que des actions. Pour un endroit qu'une relecture redonne, liez-le à une action `axis2d`, sans autre source sur cette action :

```ts
bind(Order, MouseButton.Right)
bind(OrderAt, MousePressPosition(MouseButton.Right))   // ou MouseReleasePosition(…)
```

La relecture a la même limite que pour chaque bouton : [un appui plus court qu'une frame](/fr/guide/recording#notes) n'est pas dans l'enregistrement. Son endroit y est.

Si le joueur peut changer le bouton de `Order`, changez celui de `OrderAt` avec lui.

### Le menu du clic droit

Un clic droit ouvre le menu du navigateur. Le plugin l'arrête sur le jeu quand une action a le bouton droit, ou pendant que le joueur choisit un bouton avec `captureNextInput()`. Il suit une liaison que le joueur change. À côté de l'élément du jeu (votre `canvas`, ou le `container` du moteur de rendu), et sur les boutons et les champs de texte de la page, le menu s'ouvre comme d'habitude. Sans `container`, le jeu est toute la page.

```ts
InputPlugin({ mouse: { contextMenu: false } })   // jamais sur le jeu
InputPlugin({ mouse: { contextMenu: true } })    // toujours
```

Écrivez `false` dans un jeu qui lit le bouton droit avec `useMouse()` seulement : le plugin ne peut pas le voir.

## GamepadDevice

Encapsule l'API Web Gamepad avec un snapshot par frame. Il lit toutes les manettes ; une action ne lit que celle de son joueur : voir [Manettes](/fr/guide/multiplayer#manettes). `navigator.getGamepads()` est appelé une fois par frame ; les états des boutons sont comparés entre frames pour la détection des fronts.

```ts
import { useGamepad } from '@gwenjs/input'

const gp = useGamepad()

// États des boutons — padIndex = slot de la manette (0–3)
gp.isButtonPressed(0, 0)       // pad 0, bouton 0 — maintenu
gp.isButtonJustPressed(0, 0)   // front montant
gp.isButtonJustReleased(0, 0)  // front descendant
gp.getButtonValue(0, 0)        // valeur analogique 0–1 (pour les gâchettes)

// Axes — une zone morte de 0.15 est appliquée. Pour une plus grande, mettez DeadZone() sur le binding
gp.getAxis(0, 0)               // pad 0, index d'axe 0
gp.getLeftStick(0)             // { x, y } — axes 0 et 1
gp.getRightStick(0)            // { x, y } — axes 2 et 3

// Connexion
gp.isConnected(0)
gp.connectedCount()
gp.getConnectedIndices()       // [0, 2] si les pads 0 et 2 sont connectés
```

Utilisez les constantes `GamepadButtons` pour des indices de boutons lisibles :

```ts
import { GamepadButtons, GamepadStick } from '@gwenjs/input/constants'
// GamepadButtons.South (0), .East (1), .West (2), .North (3)
// GamepadButtons.L1, .R1, .L2, .R2, .L3, .R3
// GamepadStick.Left, GamepadStick.Right
```

## TouchDevice

Suit les points de contact multi-touch et l'état des contrôles virtuels à l'écran.

```ts
import { useTouch } from '@gwenjs/input'

const touch = useTouch()

touch.isTouching()         // true si un point de contact est actif
touch.points               // Map<number, TouchPoint> — indexée par identifiant de toucher

for (const point of touch.points.values()) {
  point.position            // { x, y } — en pixels CSS du jeu
  point.deltaPosition       // { x, y } — dernier déplacement ; { x: 0, y: 0 } dès qu'une frame a tourné
  point.phase               // 'began' | 'moved' | 'stationary' | 'ended' (une frame change began et moved en stationary)
}
```

Dans un système, `deltaPosition` vaut `{ x: 0, y: 0 }` et `phase` vaut `stationary` après un déplacement : chaque frame change `began` et `moved` en `stationary` avant que le jeu lise. Pour le déplacement d'un doigt dans une frame, lisez `usePointer().delta` : la somme des déplacements du doigt depuis la dernière frame.

Un doigt est vu dans la frame qui suit. `usePointer()` lit le plus ancien doigt posé : `isJustPressed` est `true` une frame, puis `isPressed`, puis `isJustReleased` une frame. Un doigt qui vient et part entre deux frames donne `isJustPressed` et `isJustReleased` ensemble, avec `isPressed` à `false`. Un doigt annulé par le système est un relâchement. `usePointer()` ne lit pas un doigt qui commence sur un contrôle virtuel.

Une perte de focus (`blur`) ou `reset()` abandonne tous les doigts : aucun appui ne suit. Un changement de scène abandonne un doigt venu et parti sans frame pour le voir, comme pour une touche, dans les deux modes de `lockHeldOnSceneChange`. Un doigt encore posé est gardé.

Les gestes attendent aussi la frame suivante. Un tap ou un swipe démarre son action une fois, quel que soit le nombre de taps dans cette frame ; un tap dans chacune de deux frames de suite la démarre deux fois. Un pinch ou une rotation donne tout le mouvement fait depuis la dernière frame, additionné, et un geste qui finit entre deux frames garde son dernier mouvement. Ils mesurent les deux plus anciens doigts posés. Quand un doigt vient ou part, la paire est mesurée de nouveau et rien n'est ajouté pour ce changement. Une perte de focus (`blur`) ou un changement de scène abandonne un geste qu'aucune frame n'a vu, dans les deux modes de `lockHeldOnSceneChange`. Un doigt qui commence sur un contrôle virtuel ne fait aucun geste : ni tap, ni swipe, il ne fait pas partie des deux doigts d'un pinch ou d'une rotation, et il n'est pas compté parmi les doigts d'un tap à côté. L'écran à côté du contrôle donne toujours des gestes. Un doigt posé au changement de scène ne donne ni tap ni swipe quand il se lève dans la scène suivante, comme une touche tenue ne donne pas d'appui.

Lisez l'état d'une frame dans un système. Hors d'une frame (un gestionnaire DOM, par exemple), `isGestureActive()` et `getGestureValue()` voient aussi ce que les événements ont donné depuis la dernière frame.

Les joysticks virtuels et boutons configurés dans `InputPlugin({ touch: { virtualJoysticks, virtualButtons } })` sont automatiquement mappés vers des sources de binding utilisables avec `bind()`.

Un bouton virtuel suit la règle d'une touche : un tap entre deux frames démarre son action une fois, et un bouton tenu est pressé jusqu'à ce que le doigt se lève. Un doigt qui commence sur un contrôle virtuel ne fait aucun geste (voir plus haut). Un doigt annulé sur un bouton avant qu'une frame l'ait vu ne démarre rien, et un tap fait juste avant dans la même frame reste. Une perte de focus (`blur`), `reset()` ou le retrait de l'overlay relâche tous les boutons tenus. Un changement de scène abandonne un tap sur un bouton qu'aucune frame n'a vu. Un bouton qu'une frame a vu tenu est lu relâché dans la scène suivante, jusqu'à ce que le doigt se lève et appuie de nouveau. Un bouton encore enfoncé qu'aucune frame n'a vu est lu par la scène suivante comme un nouvel appui, comme une touche.

Cet exemple démarre `Jump` une fois par un tap n'importe où et une fois par un tap sur le bouton `jump` :

```ts
import { bind, defineAction, defineInputContext, TouchGesture, VirtualButton } from '@gwenjs/input'

const Jump = defineAction('Jump', { type: 'button' })
const Gameplay = defineInputContext('gameplay', {
  priority: 0,
  bindings: [
    bind(Jump, TouchGesture.Tap()),
    // le bouton est déclaré dans InputPlugin({ touch: { virtualButtons: [{ id: 'jump', ... }] } })
    bind(Jump, VirtualButton('jump')),
  ],
})
```

Pour ne pas lire le tactile, écrivez `input({ touch: { enabled: false } })` : les gestes et les contrôles virtuels sont coupés aussi. Le navigateur fait alors comme sur toute page : un tap est un clic gauche, que la souris lit, et un doigt qui bouge peut faire défiler la page.

## GyroDevice

Lit l'orientation de l'appareil (roulis, tangage, lacet) et la vitesse de rotation via l'API `DeviceOrientationEvent`.

```ts
import { useGyroscope } from '@gwenjs/input'

const gyro = useGyroscope()

// Vérifiez la disponibilité avant de lire (devient true après le premier DeviceOrientationEvent)
if (gyro.isAvailable) {
  gyro.orientation.roll    // degrés
  gyro.orientation.pitch
  gyro.orientation.yaw
}
```

Sur iOS 13+, l'API `DeviceOrientationEvent` nécessite une autorisation explicite de l'utilisateur. Demandez-la depuis un geste utilisateur :

```ts
button.onclick = async () => {
  const result = await useInput().requestMotionPermission()
  if (result === 'granted') enableGyroAim()
}
```

Consultez [`InputService.requestMotionPermission()`](/fr/api/input-service#requestmotionpermission) pour les détails.

Pour ne pas lire le gyroscope, écrivez `input({ gyro: { enabled: false } })` : les gestes de mouvement sont coupés aussi, et la permission n'est pas demandée au joueur.
