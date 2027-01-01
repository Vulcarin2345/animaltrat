"""Municipios de Puebla (217), distancia haversine y redondeo de coordenadas."""
import math
import unicodedata


def normalize(text: str) -> str:
    """Minúsculas, sin acentos y con espacios simples."""
    decomposed = unicodedata.normalize("NFKD", text or "")
    return " ".join("".join(c for c in decomposed if not unicodedata.combining(c)).casefold().split())


_NAMES = """
Acajete;Acateno;Acatlán;Acatzingo;Acteopan;Ahuacatlán;Ahuatlán;Ahuazotepec;Ahuehuetitla;Ajalpan;
Albino Zertuche;Aljojuca;Altepexi;Amixtlán;Amozoc;Aquixtla;Atempan;Atexcal;Atlixco;Atoyatempan;Atzala;
Atzitzihuacán;Atzitzintla;Axutla;Ayotoxco de Guerrero;Calpan;Caltepec;Camocuautla;Caxhuacan;Coatepec;
Coatzingo;Cohetzala;Cohuecan;Coronango;Coxcatlán;Coyomeapan;Coyotepec;Cuapiaxtla de Madero;Cuautempan;
Cuautinchán;Cuautlancingo;Cuayuca de Andrade;Cuetzalan del Progreso;Cuyoaco;Chalchicomula de Sesma;
Chapulco;Chiautla;Chiautzingo;Chiconcuautla;Chichiquila;Chietla;Chigmecatitlán;Chignahuapan;Chignautla;
Chila;Chila de la Sal;Honey;Chilchotla;Chinantla;Domingo Arenas;Eloxochitlán;Epatlán;Esperanza;
Francisco Z. Mena;General Felipe Ángeles;Guadalupe;Guadalupe Victoria;Hermenegildo Galeana;Huaquechula;
Huatlatlauca;Huauchinango;Huehuetla;Huehuetlán el Chico;Huejotzingo;Hueyapan;Hueytamalco;Hueytlalpan;
Huitzilan de Serdán;Huitziltepec;Atlequizayan;Ixcamilpa de Guerrero;Ixcaquixtla;Ixtacamaxtitlán;Ixtepec;
Izúcar de Matamoros;Jalpan;Jolalpan;Jonotla;Jopala;Juan C. Bonilla;Juan Galindo;Juan N. Méndez;Lafragua;
Libres;La Magdalena Tlatlauquitepec;Mazapiltepec de Juárez;Mixtla;Molcaxac;Cañada Morelos;Naupan;Nauzontla;
Nealtican;Nicolás Bravo;Nopalucan;Ocotepec;Ocoyucan;Olintla;Oriental;Pahuatlán;Palmar de Bravo;Pantepec;
Petlalcingo;Piaxtla;Puebla;Quecholac;Quimixtlán;Rafael Lara Grajales;Los Reyes de Juárez;San Andrés Cholula;
San Antonio Cañada;San Diego la Mesa Tochimiltzingo;San Felipe Teotlalcingo;San Felipe Tepatlán;
San Gabriel Chilac;San Gregorio Atzompa;San Jerónimo Tecuanipan;San Jerónimo Xayacatlán;San José Chiapa;
San José Miahuatlán;San Juan Atenco;San Juan Atzompa;San Martín Texmelucan;San Martín Totoltepec;
San Matías Tlalancaleca;San Miguel Ixitlán;San Miguel Xoxtla;San Nicolás Buenos Aires;
San Nicolás de los Ranchos;San Pablo Anicano;San Pedro Cholula;San Pedro Yeloixtlahuaca;San Salvador el Seco;
San Salvador el Verde;San Salvador Huixcolotla;San Sebastián Tlacotepec;Santa Catarina Tlaltempan;
Santa Inés Ahuatempan;Santa Isabel Cholula;Santiago Miahuatlán;Huehuetlán el Grande;Santo Tomás Hueyotlipan;
Soltepec;Tecali de Herrera;Tecamachalco;Tecomatlán;Tehuacán;Tehuitzingo;Tenampulco;Teopantlán;Teotlalco;
Tepanco de López;Tepango de Rodríguez;Tepatlaxco de Hidalgo;Tepeaca;Tepemaxalco;Tepeojuma;Tepetzintla;
Tepexco;Tepexi de Rodríguez;Tepeyahualco;Tepeyahualco de Cuauhtémoc;Tetela de Ocampo;Teteles de Ávila Castillo;
Teziutlán;Tianguismanalco;Tilapa;Tlacotepec de Benito Juárez;Tlacuilotepec;Tlachichuca;Tlahuapan;
Tlaltenango;Tlanepantla;Tlaola;Tlapacoya;Tlapanalá;Tlatlauquitepec;Tlaxco;Tochimilco;Tochtepec;
Totoltepec de Guerrero;Tulcingo;Tuzamapan de Galeana;Tzicatlacoyan;Venustiano Carranza;Vicente Guerrero;
Xayacatlán de Bravo;Xicotepec;Xicotlán;Xiutetelco;Xochiapulco;Xochiltepec;Xochitlán de Vicente Suárez;
Xochitlán Todos Santos;Yaonáhuac;Yehualtepec;Zacapala;Zacapoaxtla;Zacatlán;Zapotitlán;
Zapotitlán de Méndez;Zaragoza;Zautla;Zihuateutla;Zinacatepec;Zongozotla;Zoquiapan;Zoquitlán
"""

MUNICIPIOS = [n.strip() for n in _NAMES.replace("\n", "").split(";") if n.strip()]
_BY_NORM = {normalize(n): n for n in MUNICIPIOS}

# Centroides aproximados de las cabeceras más comunes (respaldo si el anuncio no envía coordenadas).
CENTROIDS = {
    "Puebla": (19.04, -98.20), "Atlixco": (18.91, -98.43), "San Pedro Cholula": (19.06, -98.30),
    "San Andrés Cholula": (19.05, -98.30), "Tehuacán": (18.46, -97.39), "Tepeaca": (18.97, -97.90),
    "Izúcar de Matamoros": (18.60, -98.47), "San Martín Texmelucan": (19.28, -98.43),
    "Huejotzingo": (19.16, -98.41), "Teziutlán": (19.82, -97.36), "Zacatlán": (19.93, -97.96),
    "Huauchinango": (20.18, -98.05), "Xicotepec": (20.28, -97.96), "Amozoc": (19.05, -98.04),
    "Acatzingo": (18.98, -97.78), "Tecamachalco": (18.88, -97.73), "Libres": (19.46, -97.69),
    "Chignahuapan": (19.84, -98.03), "Acatlán": (18.20, -98.05), "Cuautlancingo": (19.09, -98.27),
}


def canonical_municipio(name: str) -> str | None:
    return _BY_NORM.get(normalize(name))


def round_coord(value: float) -> float:
    return round(value, 2)  # ~1.1 km


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    a = (
        math.sin((p2 - p1) / 2) ** 2
        + math.cos(p1) * math.cos(p2) * math.sin(math.radians(lng2 - lng1) / 2) ** 2
    )
    return 2 * 6371.0088 * math.asin(math.sqrt(a))
