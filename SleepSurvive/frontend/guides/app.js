// Thèmes : [identifiant, nom affiché]
const CATS = [
  ["all", "Tout"], ["bases", "Bases"], ["eau", "Eau"], ["feu", "Feu"], ["abri", "Abri"],
  ["froid", "Froid"], ["chaleur", "Chaleur"], ["orientation", "Orientation"],
  ["secours", "Secours"], ["soins", "Soins"]
];

// Fiches : c = thème, t = titre, l = intro, s = étapes, w = avertissement (facultatif)
const GUIDES = [
  { id: "regle3", c: "bases", t: "La règle des 3",
    l: "Des repères pour savoir quoi traiter en premier. Ce sont des ordres de grandeur : blessure, froid ou chaleur extrêmes les raccourcissent.",
    s: ["3 minutes sans air (noyade, fumée, avalanche) : dégager les voies respiratoires passe avant tout.",
        "3 heures sans abri en climat extrême : protégez-vous du froid, du vent ou de la chaleur.",
        "3 jours sans eau : trouver et purifier de l'eau.",
        "3 semaines sans nourriture : c'est la dernière urgence."] },
  { id: "stop", c: "bases", t: "STOP : vous êtes perdu(e)",
    l: "Paniquer pousse à de mauvaises décisions. Appliquez ces quatre réflexes.",
    s: ["Stop : arrêtez-vous, asseyez-vous, buvez un peu.",
        "Think : réfléchissez avant d'agir. Qui sait où vous êtes ?",
        "Observe : météo, blessures, matériel, eau et abri à proximité.",
        "Plan : décidez de rester ou de bouger, et fixez-vous une première tâche."],
    w: "Sauf danger immédiat (crue, avalanche, orage), rester en place aide les secours à vous retrouver." },
  { id: "nourriture", c: "bases", t: "Se nourrir (en dernier)",
    l: "La nourriture est la moindre urgence : on tient des semaines sans manger.",
    s: ["Ne mangez que ce que vous reconnaissez avec certitude.",
        "Sans eau à disposition, mangez très peu : la digestion consomme de l'eau.",
        "Faites cuire poissons et viandes pour limiter les parasites."],
    w: "Champignons et plantes inconnus : dans le doute, ne les mangez pas. Une erreur peut être mortelle." },
  { id: "eau-trouver", c: "eau", t: "Trouver de l'eau",
    l: "L'eau est la priorité n°2, juste après l'abri.",
    s: ["Descendez : l'eau s'accumule au fond des vallées et suit les pentes.",
        "Le matin, essuyez la rosée avec un tissu propre et essorez-le.",
        "Récupérez la pluie avec une bâche ou un vêtement imperméable.",
        "Faites fondre neige et glace avant de les boire : les manger refroidit le corps."],
    w: "Ne buvez jamais d'eau de mer ni d'urine : elles aggravent la déshydratation." },
  { id: "eau-purifier", c: "eau", t: "Rendre l'eau potable",
    l: "Une eau claire n'est pas forcément potable.",
    s: ["Filtrez à travers un tissu pour retirer les saletés (cela ne purifie pas).",
        "Faites bouillir à gros bouillons au moins 1 minute, 3 minutes au-dessus de 2 000 m.",
        "À défaut, utilisez des pastilles de purification en suivant la notice.",
        "Laissez refroidir et gardez l'eau dans un récipient propre."] },
  { id: "feu", c: "feu", t: "Allumer un feu",
    l: "Un feu réchauffe, sèche, purifie l'eau et signale votre position.",
    s: ["Choisissez un endroit abrité du vent, sur sol sec ou sur une plateforme de branches (neige, sol mouillé).",
        "Rassemblez tout avant d'allumer : amadou (herbes sèches, écorce fine), petit bois, puis bois plus gros.",
        "Allumez l'amadou, puis ajoutez le petit bois peu à peu en laissant passer l'air.",
        "Gardez votre réserve de bois au sec, sous une bâche ou un abri."],
    w: "Jamais de feu dans un abri fermé : risque d'intoxication au monoxyde de carbone. Éteignez complètement avant de partir." },
  { id: "abri", c: "abri", t: "Construire un abri",
    l: "Isolez-vous du sol d'abord : il vole votre chaleur plus vite que l'air.",
    s: ["Choisissez un endroit à l'abri du vent, loin des cours d'eau, des branches mortes et des pentes instables.",
        "Faites un matelas de feuilles, d'herbes sèches ou de branches de sapin sous vous.",
        "Gardez un espace petit : il se réchauffe plus facilement.",
        "Couvrez le toit d'une bâche ou de branchages, avec une pente pour évacuer la pluie."],
    w: "Évitez les crêtes et les arbres isolés par temps d'orage." },
  { id: "hypothermie", c: "froid", t: "Hypothermie",
    l: "Signes : frissons intenses, gestes maladroits, paroles confuses, somnolence. Quand les frissons s'arrêtent alors que la personne reste froide, c'est grave.",
    s: ["Mettez la personne à l'abri du vent et de l'humidité.",
        "Retirez les vêtements mouillés, isolez-la du sol et couvrez-la, tête comprise.",
        "Si elle est bien consciente, donnez une boisson chaude et sucrée.",
        "Réchauffez le tronc (bouillotte tiède enveloppée), pas les membres, sans frictionner.",
        "Manipulez-la avec douceur."],
    w: "Si elle est inconsciente ou ne frissonne plus, appelez le 112 et ne la secouez pas." },
  { id: "gelures", c: "froid", t: "Gelures",
    l: "Peau blanche, grisâtre ou cireuse, dure et insensible : doigts, orteils, nez, oreilles.",
    s: ["Mettez-vous à l'abri et retirez bagues et gants serrés.",
        "Réchauffez seulement si vous ne risquez pas de retourner au froid : eau tiède (environ 37 à 39 °C), jamais de chaleur directe.",
        "Ne frottez pas, ne percez pas les cloques.",
        "Protégez avec un pansement sec et lâche."],
    w: "Une zone réchauffée puis re-gelée subit des dégâts bien plus graves." },
  { id: "deshydratation", c: "chaleur", t: "Déshydratation",
    l: "Signes : soif, urine foncée, maux de tête, vertiges, fatigue.",
    s: ["Mettez-vous à l'ombre et reposez-vous.",
        "Buvez par petites gorgées régulières.",
        "Marchez à l'aube, au crépuscule ou la nuit, jamais en plein soleil.",
        "Couvrez la peau avec des vêtements amples et clairs, et la tête."],
    w: "Rationnez l'effort, pas l'eau : garder l'eau en réserve ne vous hydrate pas." },
  { id: "coup-chaleur", c: "chaleur", t: "Coup de chaleur",
    l: "Urgence vitale : peau très chaude, confusion, malaise, parfois température au-dessus de 40 °C.",
    s: ["Appelez le 112 et mettez la personne à l'ombre.",
        "Retirez les vêtements en trop.",
        "Refroidissez vite : arrosez d'eau, éventez, poches froides sur le cou, les aisselles et l'aine.",
        "Si elle est consciente, donnez de l'eau fraîche par petites gorgées."],
    w: "Ne la laissez pas seule tant que les secours ne sont pas là." },
  { id: "soleil", c: "orientation", t: "S'orienter de jour",
    l: "Le soleil donne une direction approximative.",
    s: ["Il se lève à peu près à l'est et se couche à peu près à l'ouest.",
        "À midi solaire, il est au sud dans l'hémisphère nord, au nord dans l'hémisphère sud.",
        "Méthode du bâton : plantez-le droit, marquez le bout de son ombre, attendez 15 minutes et marquez à nouveau. La ligne entre les deux marques va de l'ouest à l'est."],
    w: "La mousse sur les arbres n'indique pas le nord de façon fiable." },
  { id: "etoiles", c: "orientation", t: "S'orienter la nuit",
    l: "Les étoiles servent de repère quand le ciel est dégagé.",
    s: ["Hémisphère nord : repérez la Grande Ourse, prolongez 5 fois la distance entre les deux étoiles du bord opposé au manche de la « casserole ». Vous arrivez à l'étoile Polaire, qui indique le nord.",
        "Hémisphère sud : prolongez environ 4,5 fois le grand axe de la Croix du Sud, puis descendez à la verticale jusqu'à l'horizon : c'est le sud.",
        "Tenez une boussole loin du métal et des appareils électroniques."] },
  { id: "signaux", c: "secours", t: "Signaux de détresse",
    l: "Des signaux répétés et réguliers attirent l'attention des secours.",
    s: ["Partout : 3 coups de sifflet, 3 éclairs de lampe ou de miroir, ou 3 feux en triangle.",
        "En montagne : 6 signaux par minute, une minute de pause, puis on recommence. La réponse est 3 signaux par minute.",
        "De jour, un miroir renvoie la lumière sur de longues distances vers un avion ou un bateau.",
        "Au sol, écrivez SOS ou tracez une grande croix avec des matériaux contrastés (pierres sur la neige, branches sur le sable).",
        "Signalez-vous quand vous entendez un moteur, pas en continu : gardez votre énergie."] },
  { id: "appel", c: "secours", t: "Appeler les secours",
    l: "Le 112 est le numéro d'urgence européen, reconnu aussi dans de nombreux autres pays. Il peut utiliser n'importe quel réseau disponible.",
    s: ["Dites qui vous êtes, où vous êtes (coordonnées GPS ou repères) et ce qui s'est passé.",
        "Précisez le nombre de personnes, les blessures et le matériel dont vous disposez.",
        "Un SMS passe parfois là où un appel échoue : montez en hauteur pour chercher du réseau.",
        "Économisez la batterie : mode économie, luminosité au minimum."],
    w: "Ne raccrochez pas avant que les secours ne vous le disent." },
  { id: "hemorragie", c: "soins", t: "Hémorragie",
    l: "Une plaie qui saigne beaucoup est la priorité absolue.",
    s: ["Appuyez fort et sans relâcher directement sur la plaie avec un tissu propre.",
        "Si le sang traverse, ajoutez un tissu par-dessus sans retirer le premier.",
        "Allongez la personne et appelez les secours.",
        "Tourniquet, en dernier recours, pour un membre qui saigne abondamment malgré la pression : serrez à quelques centimètres au-dessus de la plaie, jamais sur une articulation, et notez l'heure."],
    w: "Un tourniquet doit rester en place jusqu'à l'arrivée des secours : ne le desserrez pas." },
  { id: "altitude", c: "soins", t: "Mal des montagnes",
    l: "Au-dessus d'environ 2 500 m : maux de tête, nausées, fatigue, sommeil perturbé.",
    s: ["Arrêtez de monter, reposez-vous et buvez.",
        "Évitez l'alcool et les efforts intenses.",
        "Si les symptômes s'aggravent (essoufflement au repos, confusion, perte d'équilibre), descendez tout de suite d'au moins 300 à 500 m."],
    w: "Descendre est le seul vrai remède. Ne laissez jamais la personne seule." }
];

let currentCat = "all";
let currentSearch = "";

const listEl = document.getElementById("guide-list");
const countEl = document.getElementById("guide-count");
const searchEl = document.getElementById("search-input");
const pillsEl = document.getElementById("filter-pills");

const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// Retire les accents et les majuscules : "Eau" et "eau" ou "hémorragie" et "hemorragie" se valent
const norm = (t) => t.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const catLabel = (id) => CATS.find(([key]) => key === id)[1];

pillsEl.innerHTML = CATS.map(([key, label]) =>
  `<button class="cat-pill${key === "all" ? " active" : ""}" type="button" data-cat="${key}">${label}</button>`
).join("");

function guideHtml(g) {
  const warning = g.w ? `<p class="guide-warning"><strong>Attention :</strong> ${esc(g.w)}</p>` : "";
  return `
    <details class="guide-card" id="guide-${g.id}">
      <summary class="guide-summary">
        <span class="day-circle" aria-hidden="true">${esc(catLabel(g.c).slice(0, 2))}</span>
        <span class="forecast-text">
          <span class="guide-title">${esc(g.t)}</span>
          <span class="forecast-sub">${esc(catLabel(g.c))} · ${g.s.length} points</span>
        </span>
        <span class="guide-plus" aria-hidden="true">+</span>
      </summary>
      <div class="guide-body">
        <p>${esc(g.l)}</p>
        <ol class="guide-steps">${g.s.map((step) => `<li>${esc(step)}</li>`).join("")}</ol>
        ${warning}
      </div>
    </details>`;
}

function render() {
  const q = norm(currentSearch.trim());
  const items = GUIDES.filter((g) =>
    (currentCat === "all" || g.c === currentCat) &&
    (!q || norm([g.t, g.l, ...g.s, g.w || ""].join(" ")).includes(q))
  );
  countEl.textContent = `${items.length} fiche${items.length > 1 ? "s" : ""}`;
  listEl.innerHTML = items.length
    ? items.map(guideHtml).join("")
    : `<p class="empty-state">Aucune fiche ne correspond. Essayez un autre mot, par exemple « eau » ou « froid ».</p>`;
}

function setCat(key) {
  currentCat = key;
  pillsEl.querySelectorAll(".cat-pill").forEach((el) => el.classList.toggle("active", el.dataset.cat === key));
}

pillsEl.addEventListener("click", (event) => {
  const pill = event.target.closest("[data-cat]");
  if (!pill) return;
  setCat(pill.dataset.cat);
  render();
});

searchEl.addEventListener("input", (event) => {
  currentSearch = event.target.value;
  render();
});

// Bouton "Je suis perdu(e)" : affiche tout, ouvre la fiche STOP et fait défiler jusqu'à elle
document.getElementById("open-stop-btn").addEventListener("click", () => {
  currentSearch = "";
  searchEl.value = "";
  setCat("all");
  render();
  const card = document.getElementById("guide-stop");
  card.open = true;
  card.scrollIntoView({ behavior: "smooth", block: "center" });
});

render();
