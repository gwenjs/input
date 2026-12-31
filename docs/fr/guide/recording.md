# Enregistrement & Lecture

`@gwenjs/input` inclut un système intégré d'enregistrement et de lecture. Les enregistrements sont des snapshots d'état d'action par frame encodés en delta, rejouables à n'importe quelle vitesse.

## Cas d'usage

- **Replays déterministes** — livrez des fichiers de replay pour la validation de speedruns ou les moments forts.
- **Tests automatisés** — enregistrez une session une fois, rejouez-la en CI pour vérifier les résultats du jeu.
- **Reproduction de bugs** — laissez les joueurs exporter un enregistrement lors d'un bug, importez-le pour le reproduire exactement.
- **Lecture de tutoriel** — pré-enregistrez une séquence de tutoriel et jouez-la comme un fantôme.

## Enregistrement

Obtenez le recorder via `useInputRecorder()` ou `useInput().recorder` :

```ts
import { useInputRecorder } from '@gwenjs/input'

const recorder = useInputRecorder()

// Démarrer l'enregistrement
recorder.start()

// … jouer le scénario …

// Arrêter et exporter
recorder.stop()
const recording = recorder.export()

// Sérialiser en JSON pour le stockage
const json = JSON.stringify(recording)
localStorage.setItem('my-recording', json)
```

### API du recorder

| Méthode / Propriété | Description |
|---------------------|-------------|
| `start()` | Commence l'enregistrement. Efface les données précédentes. Lance une erreur si déjà en cours. |
| `stop()` | Termine l'enregistrement. Les données capturées sont disponibles via `export()`. |
| `export()` | Retourne l'objet `InputRecording`. |
| `state` | État courant : `'idle'` ou `'recording'`. |
| `frameCount` | Nombre de frames capturées jusqu'à présent. |

## Lecture

Obtenez l'instance de lecture via `useInputPlayback()` ou `useInput().playback` :

```ts
import { InputRecording, useInputPlayback } from '@gwenjs/input'

const playback = useInputPlayback()

// Charger un enregistrement
const json = localStorage.getItem('my-recording')
if (json) {
  playback.load(InputRecording.fromJSON(JSON.parse(json)))
  playback.play()
}
```

`InputRecording.fromJSON()` lève une erreur si le fichier n'est pas un enregistrement, ou si un de ses nombres n'est pas fini.

### API de lecture

| Méthode / Propriété | Description |
|---------------------|-------------|
| `load(recording)` | Charge un enregistrement et réinitialise la tête de lecture à la frame 0. |
| `play()` | Démarre la lecture. Surpasse les entrées des périphériques en direct pour tous les joueurs. Le pas suivant montre la première frame. |
| `pause()` | Met la lecture en pause à la frame courante. |
| `stop()` | Arrête la lecture et restaure les entrées en direct. |
| `seek(frame)` | Saute à un index de frame spécifique. La lecture continue à partir de là. |
| `state` | État courant : `'idle'`, `'playing'` ou `'paused'`. |
| `isPlaying` | `true` pendant que la lecture est active et non en pause. |
| `currentFrame` | Index de frame entier de la tête de lecture. |
| `frameCount` | Nombre total de frames dans l'enregistrement chargé. |
| `loop` | Quand `true`, la lecture redémarre après la dernière frame. Défaut : `false`. |
| `speed` | Multiplicateur de vitesse. `1` = temps réel, `0.5` = demi-vitesse, `2` = double. Défaut : `1`. |
| `onFrame(cb)` | Enregistre un callback appelé avec l'index de chaque nouvelle frame montrée, la première et la dernière aussi. |
| `onComplete(cb)` | Enregistre un callback appelé une fois quand la lecture se termine, au pas qui suit la dernière frame. |

### Positionnement

```ts
// Sauter à la frame 120 (2 secondes dans un enregistrement à 60 fps)
playback.seek(120)
```

### Contrôle de la vitesse

```ts
// Demi-vitesse pour un replay dramatique
playback.speed = 0.5
playback.play()
```

### Première et dernière frames

Le jeu voit la première frame enregistrée et la dernière, chacune pendant au moins un pas, quelle que soit la vitesse. Au pas qui suit la dernière frame, les entrées en direct reviennent et `onComplete` est appelé.

Un appui qui a eu lieu dans la première frame est signalé au premier pas. Un bouton déjà enfoncé au début de l'enregistrement se lit maintenu, sans appui signalé. Un enregistrement fait avant que cette différence soit écrite se lit maintenu aussi : refaites-le pour avoir l'appui.

`play()` après la fin ou après `stop()` repart de la première frame. Pour revenir au début pendant une lecture, appelez `stop()` puis `play()` : après `seek(0)`, le pas suivant avance déjà depuis la frame 0.

### Appuis et relâchements

`isJustTriggered` et `isJustReleased` sont vrais pendant un seul pas pour chaque appui et chaque relâchement enregistrés, quelle que soit la vitesse. Rien de nouveau n'est signalé pendant une pause : un bouton maintenu reste maintenu.

Au-dessus d'une vitesse de 1, la lecture saute des frames enregistrées. Un appui qui commence et finit dans des frames sautées n'est pas vu, et son relâchement non plus.

Après `seek()`, les boutons prennent leur valeur enregistrée sans appui ni relâchement signalé. C'est pareil quand une boucle revient à la première frame, sauf pour un appui qui a eu lieu dans cette frame. Un `load()` pendant une lecture les fait lire relâchés jusqu'à `play()`, et `stop()` rend les entrées en direct.

### Une action qui a changé depuis

Un enregistrement garde les valeurs, pas les types des actions. Si une action a maintenant un autre type, ou si une valeur est abîmée, la lecture ignore la valeur : l'action est au repos, et les autres sont jouées. Une action que le jeu n'a plus est ignorée aussi. Un seul avertissement par action dit pourquoi. Refaites l'enregistrement pour retrouver l'action.

## Lecture automatique au démarrage

Passez un enregistrement d'`InputRecording.fromJSON()` à `input({ recording })` dans `gwen.config.ts`, ou à `InputPlugin` dans le code, pour démarrer la lecture immédiatement au démarrage du moteur. Dans `gwen.config.ts`, l'enregistrement va dans le code du jeu : gardez-le court.

```ts
import { InputPlugin, InputRecording } from '@gwenjs/input'
import myRecording from './recordings/tutorial.json'

await engine.use(InputPlugin({ recording: InputRecording.fromJSON(myRecording) }))
```

## Notes

- `holdTime` n'est pas enregistré ni relu. Les systèmes dépendant de la durée de maintien exacte verront `holdTime: 0` pendant la lecture.
- Le format d'enregistrement est encodé en delta : seules les valeurs modifiées sont stockées par frame, gardant les fichiers compacts.
- Les enregistrements sont du JSON valide et peuvent être versionnés aux côtés des fixtures de test.
- Un appui plus court qu'une frame n'est ni enregistré ni relu : l'enregistrement garde une valeur par action et par frame, donc une touche enfoncée puis relâchée entre deux frames n'y laisse aucune trace.
