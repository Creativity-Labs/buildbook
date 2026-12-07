# Buildbook

Planner di montaggio in stile [KWS Rack Planner](https://kwslabs.com/racks/), ma
generico: ogni progetto è un file `build.json` + i suoi modelli 3D, e l'app
genera configuratore, distinta, passi di assemblaggio animati sul modello e
scheda stampabile.

Primo progetto incluso: **Dial Box SGI** (`builds/dialbox-sgi/`), ricavato dal
repository `dialbox-sgi/` (STL parametrici, BOM, schemi SVG, `docs/assembly.md`).

## Avvio

```sh
./serve.sh            # http://localhost:8791 → home dei progetti
```

Nessun build step: moduli ES nativi, three.js vendorizzato in `vendor/`.
Serve solo un server statico (il `file://` non funziona per i moduli e gli STL).

- `/` → home con l'elenco dei progetti (`home.js`, legge `builds/index.json`)
- `/planner.html?build=<id>` → planner del progetto

## Come è fatto

```
buildbook/
├── index.html          # home: elenco progetti
├── home.js             # legge builds/index.json e monta le schede
├── planner.html        # planner: montaggio, distinta, schemi
├── app.js              # scena 3D, passi, distinta, stampa, diagnostica
├── style.css
├── vendor/             # three.js + OrbitControls + STLLoader + kit spacemouse
├── .nojekyll           # GitHub Pages: niente Jekyll, file serviti così come sono
├── .github/workflows/  # deploy su Pages a ogni push su main
└── builds/
    ├── index.json      # elenco degli id pubblicati
    └── dialbox-sgi/
        ├── build.json  # il progetto: parti, hardware, passi, BOM, schemi
        ├── stl/        # geometrie, già in coordinate di assieme
        ├── docs/       # schemi SVG
        └── renders/    # render CAD (esploso, assieme)
```

Apri un altro progetto con `planner.html?build=<id>` (la cartella deve stare in `builds/`).

## Cosa fa

- **Montaggio**: i passi accendono/spegnono parti e minuteria con dissolvenza e
  ingresso animato; la camera vola sul dettaglio del passo.
- **Stato per passo**: "Raggi X" rende trasparenti i gusci, lo slider "Esploso"
  allontana i gruppi, click su un pezzo per nome e misura.
- **Distinta**: quantità e note per sezione, con spunte salvate nel browser.
- **Schemi**: gli SVG/PNG del progetto, ingrandibili.
- **Stampa scheda**: `Stampa scheda` produce un PDF con tutti i passi e la BOM.
- **Diagnostica** sempre visibile in basso a destra (fps, draw call, triangoli,
  errori JS, spacemouse): click per il pannello.
- Tastiera: ←/→ passi, `X` raggi X, `E` esploso.
- SpaceMouse: kit DRKZ con lock; `t`/rot navigano, il tasto laterale re-inquadra.

## Aggiungere un progetto

1. Crea `builds/<id>/` e copia gli STL in coordinate **di assieme** (non di
   stampa). Se un pezzo è esportato in posizione di stampa, dichiara la
   trasformazione in `build.json` (vedi `lid` qui sotto) o ri-esportalo.
2. Scrivi `build.json`:

```jsonc
{
  "id": "<id>",
  "title": "…",
  "subtitle": "…",
  "rev": "rev A",
  "source": "…",                       // provenienza dei dati
  "blurb": "…",                        // una riga in testata
  "view": { "pos": [x,y,z], "target": [x,y,z] },
  "lid": {                             // opzionale: trasformazione di gruppo
    "position": [0,-0.776,42.898],     //   per pezzi esportati in piano
    "rx": 195,
    "pivot": [132,42,53]               //   centro per la rotazione nei passi
  },
  "parts": [
    {
      "id": "body_left", "name": "Corpo sinistro", "file": "stl/body_left.stl",
      "qty": 1, "color": "#dcd5c6", "group": "body_left",
      "from": 2,                        // primo passo in cui compare
      "to": 99,                         // ultimo passo (default: sempre)
      "enter": [26,0,0],                // offset di ingresso animato
      "info": "…",                      // scheda al click
      "transform": "lid",               // applica position+rx del blocco lid
      "instances": [[x,y,z], …]         // per pezzi ripetuti (es. 8 manopole)
    }
  ],
  "hardware": [
    {
      "id": "screw", "name": "Viti M3", "spec": "…", "qty": 4,
      "group": "lid", "from": 8, "enter": [0,0,28],
      "proxy": { "kind": "screw", "r": 1.5, "h": 12, "head": 3.3 },
      "instances": [{ "p": [x,y,z], "axis": [dx,dy,dz] }, …]
    }
  ],
  "steps": [
    {
      "n": 1, "title": "…", "tag": "meccanica",
      "text": "…", "tip": "…",
      "check": ["…", "…"],              // spunte = passo completato
      "offsets": { "lid": [0,0,85] },   // offset per gruppo in questo passo
      "rot": { "lid": 180 },            // rotazione di gruppo (gradi, asse X)
      "camera": { "pos": [x,y,z], "target": [x,y,z] }
    }
  ],
  "bom": [ { "section": "…", "items": [ { "qty": 1, "name": "…", "note": "…" } ] } ],
  "schematics": [ { "title": "…", "src": "docs/schema.svg", "note": "…" } ]
}
```

3. Verifica in browser: `?build=<id>`, passa tutti i passi con ←/→, controlla
   che nessun pezzo "voli" nella posizione sbagliata.

### Tipi di proxy disponibili

`insert`, `screw`, `grub`, `led`, `encoder`, `board` (`w/l/h/color/usb`),
`de9`, `foot`, `wire` (con `links: [[p0,p1,p2], …]`).

Gli assi dei proxy sono locali **+Y**, tranne `encoder` e `led` che usano
**+Z** e vanno montati con `"orient": "lid"`.

## Pubblicare su GitHub Pages

Il sito è già statico e **regge il sottopercorso** (`/repo/`), quindi funziona
senza modifiche come *project site*. Testato aprendo la cartella da un server
radicato un livello sopra (`http://localhost:8792/buildbook/`).

1. Repo **pubblico** su GitHub (Pages gratuito non serve per i repo privati).
2. Settings → **Pages** → *Source*: **GitHub Actions**. Il workflow incluso
   (`.github/workflows/pages.yml`) pubblica la radice a ogni push su `main`.
3. Dopo il primo deploy: `https://<owner>.github.io/<repo>/`.
   In alternativa, senza Actions: *Source* → *Deploy from a branch* → `main` / `/`.
   (Se scegli il branch, cancella il workflow o lascialo inerte.)

Chi pubblica un progetto nuovo fa due cose: mette la cartella in `builds/` e
aggiunge l'id in `builds/index.json`. Nient'altro: non c'è niente da compilare.

Note:

- **SpaceMouse**: il kit usa il proxy same-origin `/api/spacemouse/` di nginx.
  Su GitHub Pages non esiste; l'app lo rileva e lo disattiva (diagnostica:
  `host statico`) invece di restare in polling.
- **Cache**: Pages serve con `max-age=600` circa; dopo un push può servire un
  refresh forzato per vedere gli STL aggiornati.
- **Nessun backend**: niente login, niente upload. Le spunte dei passi stanno in
  `localStorage`, quindi sono per browser, non per utente.
- Per un dominio tuo (`buildbook.example.org`) basta un file `CNAME` con il
  dominio e il record DNS `CNAME → <owner>.github.io`.

## Limiti noti / prossimi passi

- Le geometrie sono STL: niente STEP o 3MF (il viewer `3dfx` li ha, si può
  riusare il loader).
- Nessun export DXF/PDF parametrico: la stampa è la scheda HTML.
- Non c'è ancora una home che elenca i progetti (`builds/index.json`).
- La trasformazione `lid` è cablata sul nome del gruppo; per più assiemi
  conviene generalizzare in `groups: { id: {position, rx, pivot} }`.

## Verifica fatta

Testato con Chromium headless (SwiftShader) su viewport 1680×1020 e 414×896:
9 passi, nessun errore JS, 6 STL caricati, distinta e schemi popolati, scheda di
stampa generata (≈7 KB di HTML). Provato anche da sottopercorso
(`/buildbook/`): home, apertura del planner, navigazione passi, spacemouse
saltato. La resa a 60 fps va verificata su GPU reale.
