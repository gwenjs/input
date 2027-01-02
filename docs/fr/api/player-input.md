# PlayerInput

Gestionnaire d'état d'entrée par joueur. Gère une pile de contextes, l'assignation des périphériques, l'évaluation des actions par frame, le rebinding à l'exécution et l'import/export de snapshots de bindings.

Obtenu via `usePlayer(index)` ou `useInput().player(index)`.

```ts
class PlayerInput {
  readonly index: number   // slot joueur (base 0)
}
```

## Gestion des contextes

### activateContext

```ts
activateContext(name: string): void
```

Active un contexte d'entrée enregistré par son nom. Une touche ou un bouton déjà enfoncé n'est pas un appui pour ses actions bouton avant d'être relâché une fois.

| Paramètre | Type | Description |
|-----------|------|-------------|
| `name` | `string` | Nom du contexte tel que défini dans `defineInputContext()`. |

**Lève** `Error` si le contexte n'a jamais été enregistré.

```ts
player.activateContext('gameplay')
player.activateContext('ui-pause-menu')
```

### deactivateContext

```ts
deactivateContext(name: string): void
```

Désactive un contexte d'entrée par son nom. Sans effet s'il n'est pas actif. Ses actions s'arrêtent, sans front plus tard.

| Paramètre | Type | Description |
|-----------|------|-------------|
| `name` | `string` | Nom du contexte à désactiver. |

### getActiveContexts

```ts
getActiveContexts(): string[]
```

Retourne les noms de tous les contextes actuellement actifs pour ce joueur, triés par priorité décroissante.

## Appareil du joueur

### assignDevice

```ts
assignDevice(type: DeviceType, slot?: number): void
```

Dit quelle manette fait bouger le joueur. Voir [Manettes](/fr/guide/multiplayer#manettes).

| Paramètre | Type | Défaut | Description |
|-----------|------|--------|-------------|
| `type` | `'keyboard+mouse' \| 'gamepad' \| 'touch'` | — | `'gamepad'` prend la manette de `slot`. |
| `slot` | `number` | `0` | Slot de la manette (0–3). |

Avec un autre type, le joueur 0 lit quand même la manette de `slot` si aucun joueur de type `'gamepad'` ne l'a.

`player.assignedDevice` redonne le `type` et le `slot`.

## Lecture des actions

### action

```ts
action<T extends ActionType>(ref: ActionRef<T>): ActionState<T>
```

Retourne l'état courant par frame d'une action pour ce joueur.

| Paramètre | Type | Description |
|-----------|------|-------------|
| `ref` | `ActionRef<T>` | La référence d'action issue de `defineAction()` ou `defineInputSchema()`. |

```ts
onUpdate(() => {
  const jump = player.action(Jump)   // ButtonActionState
  const move = player.action(Move)   // Axis2DActionState

  jump.isPressed         // true tant que maintenu
  jump.isJustTriggered   // premier frame d'activation
  jump.isJustReleased    // premier frame après relâchement
  jump.holdTime          // secondes maintenu

  move.value             // { x, y } traité
  move.rawValue          // { x, y } avant processeurs
  move.magnitude         // longueur euclidienne
})
```

## Rebinding à l'exécution

### rebind

```ts
rebind(action: ActionRef<ActionType>, bindingIndex: number, newSource: BindingSource): boolean
```

Remplace un binding spécifique pour ce joueur. N'affecte pas les autres joueurs.

| Paramètre | Type | Description |
|-----------|------|-------------|
| `action` | `ActionRef<ActionType>` | L'action à remapper. |
| `bindingIndex` | `number` | La place du binding parmi tous ceux de l'action, à partir de 0, dans l'ordre des contextes déclarés. Un contexte qui s'ouvre ou se ferme ne la change pas. `getRemappableActions()` la donne sous le nom `index`. |
| `newSource` | `BindingSource` | La nouvelle source d'entrée. |

```ts
// Remapper le binding 0 de Jump de Space à KeyZ pour ce joueur
player.rebind(Jump, 0, Keys.Z)
```

Retourne `true` quand le binding a changé. Sinon, retourne `false`, avec la raison dans un avertissement : ce binding n'existe pas, ou la source ne peut pas piloter l'action. Un stick entier sur une action `axis1d` en est un exemple : liez `GamepadStick.LeftX`. Ce qui n'est pas une source, comme `null`, est refusé sur toute action.

`rebind()` et `importBindings()` ne vérifient pas le code d'une touche : `'Q'` passe sans message et ne répond jamais, le code est `Keys.Q`. Pour une touche, `captureNextInput()` donne son code.

Si la touche, le bouton ou le stick de `newSource` est tenu, une action bouton ne le lit pas avant qu'il soit relâché une fois. L'appui qui choisit une commande dans un menu n'est pas un appui de l'action, même si le menu appelle `rebind()` quelques frames plus tard. Cela vaut pour les touches, les boutons de souris, les boutons de manette, les boutons virtuels et les sticks, dans un jeu avec ou sans scènes. Chaque touche tenue d'un composite attend seule, et les autres touches agissent. Une action axe attend aussi pour une touche ou un bouton, et son composite vaut 0 tant qu'une de ses touches est enfoncée. Une action axe lit un stick tout de suite. Pour une action bouton, une source qui ne vaut jamais 0, comme un axe du gyroscope dans une main, a besoin d'un `DeadZone` ([pourquoi](../guide/interactions.md#allof)). Pour une touche ou un bouton, prenez la source avec `captureNextInput()` : votre propre écouteur DOM peut passer avant que le plugin d'entrée connaisse la touche.

### resetBinding

```ts
resetBinding(action: ActionRef<ActionType>, bindingIndex: number): void
```

Rend à un binding sa source par défaut. Le numéro est celui de `rebind()`. Une touche tenue à ce moment n'est pas un appui de l'action qui la reçoit : voir [`resetBindings()`](#resetbindings).

### resetBindings

```ts
resetBindings(): void
```

Efface tous les overrides de bindings du joueur, restaurant les valeurs par défaut du contexte.

Une action bouton qui reçoit une touche, un bouton ou un stick tenu se lit au repos, sans front, jusqu'à ce qu'il soit relâché une fois. Un binding qui garde sa source continue, sans second appui. Un axe lit sa valeur tout de suite. C'est pareil pour `resetBinding()`, `importBindings()` et `activateAccessibilityProfile()`.

### captureNextInput

```ts
captureNextInput(options?: { timeout?: number }): Promise<BindingSource | null>
```

Attend la prochaine touche, le prochain bouton de souris ou de la manette de ce joueur, et le retourne comme `BindingSource` : un clic donne `MouseButton.Left`, un bouton de manette donne son numéro. Retourne `null` en cas de timeout.

| Paramètre | Type | Description |
|-----------|------|-------------|
| `options.timeout` | `number` | Millisecondes d'attente avant de résoudre `null`. Défaut : `5000`. |

Utile pour implémenter une UI « appuyez sur une touche pour remapper ». Comparez avec `null` : le premier bouton de manette vaut `0`.

```ts
const source = await player.captureNextInput({ timeout: 5000 })
if (source !== null) player.rebind(Jump, 0, source)
```

Un clic sur un bouton d'un menu est pour le menu, et `captureNextInput()` ne le voit pas. Dans un menu, donnez-lui une zone avec `data-gwen-input="on"` où cliquer : voir [Un menu sur le jeu](../guide/devices.md#un-menu-sur-le-jeu).

Certains claviers virtuels envoient un appui sans nommer la touche. Une telle touche ne peut pas être liée à une action : `captureNextInput()` l'écarte et continue d'attendre. Pour « appuyez sur une touche », lisez `input.keyboard.getJustPressedKeys()` à chaque frame, avec `input = useInput()` : il voit aussi une touche sans nom, sous la forme `""`.

Un clavier virtuel s'ouvre pour un champ de texte, et une touche tapée dans un champ est pour le champ. Pour la lire de ces deux façons, écrivez `data-gwen-input="on"` sur ce champ.

## Import/export des bindings

### exportBindings

```ts
exportBindings(): BindingsSnapshot
```

Retourne un snapshot sérialisable de tous les overrides de bindings du joueur.

```ts
player.rebind(Jump, 0, Keys.J)
player.exportBindings()
// { version: 2, player: 0, overrides: [
//   { actionId: 'Jump', context: 'gameplay', bindingIndex: 0, newBinding: 'KeyJ' }
// ] }
```

Ici, `bindingIndex` est la place du binding parmi ceux de l'action **dans son contexte**. Une mise à jour du jeu peut ajouter un contexte, ou un binding d'une autre action : les touches des joueurs restent en place. Si vous renommez un contexte, ou si vous ajoutez, retirez ou déplacez un binding de la même action dans son contexte, une touche sauvée peut perdre son binding, ou en trouver un autre. Ajoutez un nouveau binding après les autres.

### importBindings

```ts
importBindings(snapshot: BindingsSnapshot): readonly BindingImportIssue[]
```

Restaure les bindings depuis un snapshot précédemment exporté. Rend ce qui a été laissé de côté, dans l'ordre du fichier, et `[]` quand tout s'applique. Ce qui est tenu à ce moment n'est pas un appui : voir [`resetBindings()`](#resetbindings).

| Paramètre | Type | Description |
|-----------|------|-------------|
| `snapshot` | `BindingsSnapshot` | Snapshot issu de `exportBindings()`. |

Une source qui ne peut pas piloter son action est laissée de côté, avec un avertissement. Ce binding garde sa valeur par défaut, et les autres sont restaurés : un fichier de touches abîmé n'arrête pas les autres actions. C'est pareil pour une action, un contexte ou une place que le jeu n'a plus.

Un snapshot de version 1 ne disait pas le contexte d'un binding. Il est refusé, avec un avertissement : les bindings ne changent pas. C'est pareil pour une version que ce jeu ne connaît pas encore, et pour ce qui n'est pas un snapshot.

Chaque élément a une `reason`, une valeur stable à tester et à traduire :

| `reason` | Ce qui s'est passé | Champs |
|----------|--------------------|--------|
| `"unknown-action"` | Le jeu n'a pas cette action. | `actionId`, `context`, `bindingIndex` |
| `"unknown-binding"` | L'action n'a pas de binding à cette place de ce contexte. | `actionId`, `context`, `bindingIndex` |
| `"unreadable-source"` | Le contrôle manque ou est abîmé. | `actionId`, `context`, `bindingIndex` |
| `"wrong-axes"` | Le contrôle ne peut pas piloter l'action, comme un stick entier pour un seul axe. | `actionId`, `context`, `bindingIndex` |
| `"incomplete-entry"` | L'action, le contexte ou la place manque ou est d'un autre type. | les trois mêmes, `undefined` pour ce qui est illisible |
| `"unsupported-version"` | Une autre version du jeu a sauvé le fichier. Il est refusé en entier. | aucun |
| `"not-a-snapshot"` | Ce n'est pas un fichier d'`exportBindings()`. Il est refusé en entier. | aucun |

Un fichier refusé en entier donne un seul élément. Une touche dont le code n'existe pas, comme `'Q'`, s'applique et ne donne aucun élément : voir [`rebind()`](#rebind). Voir [un écran de réglages qui prévient le joueur](/fr/guide/multiplayer#prevenir-le-joueur-de-ce-qui-a-ete-laisse-de-cote).

## Accessibilité

### activateAccessibilityProfile

```ts
activateAccessibilityProfile(name: string): void
```

Applique un profil d'accessibilité nommé (un préréglage `BindingsSnapshot` enregistré via `InputPlugin({ accessibilityProfiles: {...} })`). Ce qui est tenu à ce moment n'est pas un appui : voir [`resetBindings()`](#resetbindings).

| Paramètre | Type | Description |
|-----------|------|-------------|
| `name` | `string` | Nom du profil tel qu'enregistré dans la config du plugin. |

### getRemappableActions

```ts
getRemappableActions(): RemappableAction[]
```

Retourne la liste de toutes les actions remappables avec leurs bindings effectifs courants, de tous les contextes déclarés, actifs ou non. Utile pour construire une UI de rebinding : groupez les bindings par `context`.

Chaque `RemappableAction` contient :
- `name: string` — nom lisible de l'action
- `type: ActionType` — `'button'` | `'axis1d'` | `'axis2d'`
- `bindings: Array<{ index, context, source, displayName, isOverridden }>` : `displayName` est le nom à montrer au joueur, voir [les noms dans un menu de contrôles](/fr/guide/multiplayer#les-noms-dans-un-menu-de-controles)
