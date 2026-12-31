import type { Region } from "./types.ts";

export interface Country { code: string; name: string; region: Region; aliases: string[]; cities: string[] }

const c = (code: string, name: string, region: Region, aliases: string, cities: string): Country => ({
  code, name, region,
  aliases: [name, ...aliases.split(",")].map((s) => s.trim()).filter(Boolean),
  cities: cities.split(",").map((s) => s.trim()).filter(Boolean),
});

/** The allow-list. To add a country, add one line here; nothing else needs to change. */
export const COUNTRIES: Country[] = [
  c("GB", "United Kingdom", "Western Europe", "uk,u.k.,great britain,england,scotland,wales,northern ireland,vereinigtes konigreich,royaume-uni", "london,manchester,birmingham,leeds,bristol,edinburgh,glasgow,cambridge,oxford,belfast,cardiff,liverpool,sheffield,nottingham,newcastle upon tyne,reading,brighton,southampton,milton keynes,guildford,bath,york,leicester,coventry,aberdeen,cheltenham"),
  c("IE", "Ireland", "Western Europe", "republic of ireland,irland,irlande", "dublin,cork,galway,limerick,waterford"),
  c("DE", "Germany", "Western Europe", "deutschland,allemagne,alemania,duitsland,ドイツ", "berlin,munich,munchen,muenchen,hamburg,frankfurt,cologne,koln,stuttgart,dusseldorf,duesseldorf,leipzig,dresden,hannover,hanover,nuremberg,nurnberg,karlsruhe,mannheim,heidelberg,bonn,essen,dortmund,bremen,aachen,freiburg,darmstadt,munster,mainz,augsburg,potsdam,wiesbaden,walldorf,regensburg,ulm,kiel,jena,ingolstadt,bielefeld,wolfsburg,erlangen,braunschweig,saarbrucken,bochum,duisburg,kassel,paderborn,wurzburg,garching"),
  c("NL", "Netherlands", "Western Europe", "the netherlands,nederland,holland,niederlande,pays-bas", "amsterdam,rotterdam,the hague,den haag,utrecht,eindhoven,delft,groningen,leiden,haarlem,arnhem,nijmegen,tilburg,breda,den bosch,'s-hertogenbosch,amersfoort,hilversum,veldhoven,enschede,maastricht,almere,hoofddorp,zwolle,schiphol,amstelveen"),
  c("FR", "France", "Western Europe", "frankreich,francia,frankrijk", "paris,lyon,marseille,toulouse,nice,nantes,bordeaux,lille,strasbourg,montpellier,rennes,grenoble,sophia antipolis,ile-de-france,aix-en-provence,la defense,puteaux,courbevoie,levallois-perret,boulogne-billancourt,massy,rouen,annecy"),
  c("BE", "Belgium", "Western Europe", "belgie,belgique,belgien,belgica", "brussels,brussel,bruxelles,antwerp,antwerpen,ghent,gent,leuven,liege,mechelen,bruges,hasselt,namur,kortrijk"),
  c("LU", "Luxembourg", "Western Europe", "luxemburg", "esch-sur-alzette,luxembourg city"),
  c("CH", "Switzerland", "Western Europe", "schweiz,suisse,svizzera,suiza", "zurich,zuerich,geneva,geneve,basel,lausanne,bern,zug,lugano,winterthur,st. gallen,lucerne,luzern,neuchatel"),
  c("AT", "Austria", "Western Europe", "osterreich,oesterreich,autriche", "vienna,wien,graz,linz,salzburg,innsbruck,klagenfurt,villach"),

  c("SE", "Sweden", "Nordics", "sverige,schweden,suede", "stockholm,gothenburg,goteborg,malmo,uppsala,lund,linkoping,vasteras,orebro,umea,helsingborg,norrkoping,solna,kista,lulea,jonkoping"),
  c("DK", "Denmark", "Nordics", "danmark,danemark,danemark", "copenhagen,kobenhavn,aarhus,odense,aalborg,lyngby,ballerup,billund"),
  c("NO", "Norway", "Nordics", "norge,norwegen", "oslo,bergen,trondheim,stavanger,tromso,kristiansand"),
  c("FI", "Finland", "Nordics", "suomi,finnland", "helsinki,espoo,tampere,oulu,turku,vantaa,jyvaskyla"),
  c("IS", "Iceland", "Nordics", "", "reykjavik,kopavogur"),

  c("ES", "Spain", "Southern Europe", "espana,spanien,espagne", "madrid,barcelona,valencia,malaga,seville,sevilla,bilbao,zaragoza,alicante,palma de mallorca,las palmas,san sebastian,a coruna,vigo,girona,granada,murcia"),
  c("PT", "Portugal", "Southern Europe", "", "lisbon,lisboa,porto,braga,coimbra,aveiro,oeiras,funchal,faro,leiria,matosinhos"),
  c("IT", "Italy", "Southern Europe", "italia,italien,italie", "milan,milano,rome,roma,turin,torino,bologna,florence,firenze,naples,napoli,genoa,genova,padua,padova,verona,venice,venezia,trento,pisa,modena,bari,catania,trieste"),
  c("GR", "Greece", "Southern Europe", "hellas,griechenland", "athens,thessaloniki,patras,heraklion,marousi"),
  c("MT", "Malta", "Southern Europe", "", "valletta,sliema,st julians,st. julian's,saint julian's,gzira"),
  c("CY", "Cyprus", "Southern Europe", "zypern", "limassol,nicosia,larnaca,paphos"),

  c("PL", "Poland", "Central Europe & Baltics", "polska,polen,pologne", "warsaw,warszawa,krakow,cracow,wroclaw,gdansk,poznan,lodz,katowice,gdynia,lublin,szczecin,rzeszow,bialystok,sopot,gliwice,bydgoszcz"),
  c("CZ", "Czechia", "Central Europe & Baltics", "czech republic,cesko,ceska republika,tschechien", "prague,praha,brno,ostrava,plzen,pilsen,olomouc"),
  c("HU", "Hungary", "Central Europe & Baltics", "magyarorszag,ungarn", "budapest,debrecen,szeged,pecs,gyor"),
  c("RO", "Romania", "Central Europe & Baltics", "rumanien", "bucharest,bucuresti,cluj-napoca,cluj,iasi,timisoara,brasov,sibiu,craiova,oradea"),
  c("BG", "Bulgaria", "Central Europe & Baltics", "bulgarien", "sofia,plovdiv,varna,burgas"),
  c("SK", "Slovakia", "Central Europe & Baltics", "slovak republic,slovensko", "bratislava,kosice,zilina"),
  c("SI", "Slovenia", "Central Europe & Baltics", "slovenija", "ljubljana,maribor"),
  c("HR", "Croatia", "Central Europe & Baltics", "hrvatska,kroatien", "zagreb,osijek,rijeka,varazdin"),
  c("EE", "Estonia", "Central Europe & Baltics", "eesti,estland", "tallinn,tartu"),
  c("LV", "Latvia", "Central Europe & Baltics", "latvija,lettland", "riga"),
  c("LT", "Lithuania", "Central Europe & Baltics", "lietuva,litauen", "vilnius,kaunas,klaipeda"),

  c("RS", "Serbia", "Rest of Europe", "srbija,serbien", "belgrade,beograd,novi sad,nis"),
  c("UA", "Ukraine", "Rest of Europe", "ukraina,україна", "kyiv,kiev,lviv,kharkiv,odesa,odessa,dnipro,київ,львів"),
  c("MD", "Moldova", "Rest of Europe", "republic of moldova", "chisinau"),
  c("AL", "Albania", "Rest of Europe", "", "tirana"),
  c("BA", "Bosnia & Herzegovina", "Rest of Europe", "bosnia,bosnia and herzegovina,bosna", "sarajevo,banja luka,mostar,tuzla"),
  c("ME", "Montenegro", "Rest of Europe", "crna gora", "podgorica"),
  c("MK", "North Macedonia", "Rest of Europe", "macedonia", "skopje,bitola"),
  c("XK", "Kosovo", "Rest of Europe", "", "pristina,prishtina,prizren"),
  c("GE", "Georgia", "Rest of Europe", "საქართველო", "tbilisi,batumi"),
  c("AM", "Armenia", "Rest of Europe", "", "yerevan,gyumri"),
  c("MC", "Monaco", "Rest of Europe", "", "monte carlo"),
  c("LI", "Liechtenstein", "Rest of Europe", "", "vaduz,schaan"),

  c("JP", "Japan", "East Asia", "日本,japon", "tokyo,osaka,kyoto,yokohama,fukuoka,nagoya,sapporo,kobe,sendai,shibuya,minato-ku,chiyoda,kawasaki,tsukuba,東京,大阪,京都,横浜,福岡,名古屋,渋谷,神奈川,札幌"),
  c("CN", "China", "East Asia", "中国,mainland china,people's republic of china,prc", "beijing,shanghai,shenzhen,guangzhou,hangzhou,chengdu,suzhou,nanjing,wuhan,xi'an,xian,tianjin,chongqing,dalian,xiamen,zhuhai,hefei,qingdao,dongguan,wuxi,北京,上海,深圳,广州,杭州,成都,苏州,南京,武汉,西安"),
  c("HK", "Hong Kong", "East Asia", "hong kong sar,hongkong,香港", "kowloon,wan chai,quarry bay,kwun tong"),
  c("TW", "Taiwan", "East Asia", "台灣,台湾,臺灣", "taipei,hsinchu,taichung,kaohsiung,tainan,taoyuan,台北,臺北,新竹,台中,高雄"),
  c("KR", "South Korea", "East Asia", "korea,republic of korea,korea republic of,대한민국,한국", "seoul,busan,pangyo,seongnam,incheon,daejeon,suwon,daegu,서울,판교,성남,부산,대전"),

  c("SG", "Singapore", "Southeast Asia", "singapur,singapour,新加坡", ""),
  c("VN", "Vietnam", "Southeast Asia", "viet nam,việt nam", "ho chi minh,ho chi minh city,hcmc,hcm,saigon,hanoi,ha noi,da nang,danang,can tho"),
  c("TH", "Thailand", "Southeast Asia", "ประเทศไทย", "bangkok,chiang mai,phuket,nonthaburi,chonburi,กรุงเทพ"),
  c("MY", "Malaysia", "Southeast Asia", "", "kuala lumpur,penang,petaling jaya,cyberjaya,selangor,johor bahru,johor,george town,shah alam,subang jaya"),
  c("ID", "Indonesia", "Southeast Asia", "", "jakarta,bandung,surabaya,yogyakarta,bali,denpasar,tangerang,medan,batam,bsd city"),
  c("PH", "Philippines", "Southeast Asia", "the philippines,pilipinas", "manila,makati,taguig,cebu,quezon city,pasig,davao,bonifacio global city,mandaluyong"),

  c("AE", "United Arab Emirates", "Middle East", "uae,u.a.e.,emirates,الإمارات", "dubai,abu dhabi,sharjah,ajman,ras al khaimah,دبي"),
  c("SA", "Saudi Arabia", "Middle East", "ksa,kingdom of saudi arabia,السعودية", "riyadh,jeddah,dammam,khobar,al khobar,dhahran,neom,mecca,الرياض"),
  c("QA", "Qatar", "Middle East", "", "doha,lusail"),
  c("BH", "Bahrain", "Middle East", "", "manama"),
  c("KW", "Kuwait", "Middle East", "", "kuwait city"),
  c("OM", "Oman", "Middle East", "", "muscat"),
  c("IL", "Israel", "Middle East", "ישראל", "tel aviv,tel-aviv,jerusalem,haifa,herzliya,ramat gan,petah tikva,petach tikva,netanya,ra'anana,raanana,beer sheva,be'er sheva,yokneam,rehovot,hod hasharon,kfar saba,rosh haayin,caesarea,bnei brak"),
  c("JO", "Jordan", "Middle East", "", "amman"),
  c("LB", "Lebanon", "Middle East", "", "beirut"),
  c("TR", "Turkey", "Middle East", "turkiye,tuerkei,turkei", "istanbul,ankara,izmir,bursa,antalya,kocaeli,gebze"),

  c("EG", "Egypt", "Africa", "misr,مصر", "cairo,giza,alexandria egypt,new cairo,القاهرة"),
  c("ZA", "South Africa", "Africa", "republic of south africa,suid-afrika,gauteng,western cape,eastern cape,northern cape,kwazulu-natal,kwazulu natal,limpopo,mpumalanga", "cape town,johannesburg,joburg,pretoria,durban,sandton,stellenbosch,centurion,midrand,randburg,umhlanga,gqeberha,port elizabeth,bloemfontein,bellville,somerset west,pietermaritzburg,potchefstroom"),

  // Hamilton, Newcastle and Victoria are left out: alone, they are more often somewhere else.
  c("AU", "Australia", "Oceania", "new south wales,queensland,tasmania,nsw,qld", "sydney,melbourne,brisbane,perth,adelaide,canberra,gold coast,hobart,parramatta,geelong,wollongong,north sydney"),
  c("NZ", "New Zealand", "Oceania", "aotearoa", "auckland,wellington,christchurch,dunedin,tauranga,queenstown,palmerston north"),

  // Victoria, Hamilton, Windsor, Richmond and Surrey are left out: they count only with a province or the country beside them.
  c("CA", "Canada", "Canada", "kanada,ontario,quebec,british columbia,alberta,manitoba,saskatchewan,nova scotia,new brunswick,newfoundland and labrador,newfoundland,prince edward island,yukon,nunavut,northwest territories,greater toronto area", "toronto,montreal,vancouver,north vancouver,calgary,ottawa,edmonton,winnipeg,quebec city,kitchener,waterloo,mississauga,markham,brampton,burnaby,laval,gatineau,kanata,oakville,etobicoke,north york,richmond hill,guelph,saskatoon,regina,halifax,fredericton,moncton,charlottetown,st. john's,saint john's,kelowna,nanaimo,longueuil,brossard,sherbrooke,saguenay,trois-rivieres,thunder bay,oshawa,lethbridge,whitehorse"),

  // Its file is the biggest, so the site loads it last. US_ONLY in the site and "US last" in location.ts rely on this code.
  c("US", "United States", "United States", "usa,us,u.s.,u.s.a.,united states of america,the united states", "new york,new york city,nyc,manhattan,brooklyn,san francisco,south san francisco,sf bay area,bay area,seattle,boston,chicago,los angeles,austin,denver,dallas,houston,atlanta,miami,san diego,san jose,palo alto,mountain view,menlo park,sunnyvale,santa clara,redwood city,cupertino,san mateo,foster city,oakland,berkeley,santa monica,culver city,irvine,philadelphia,pittsburgh,washington dc,washington d.c.,phoenix,scottsdale,salt lake city,lehi,minneapolis,detroit,nashville,raleigh,charlotte,tampa,orlando,boulder,bellevue,kirkland,redmond,las vegas,portland"),
];

export const REMOTE_CODE = "RM";
export const US = "US";
export const BY_CODE: Record<string, Country> = Object.fromEntries(COUNTRIES.map((x) => [x.code, x]));
export const countryName = (code: string) => (code === REMOTE_CODE ? "Remote, no country" : BY_CODE[code]?.name ?? code);
export const regionOf = (code: string): Region => BY_CODE[code]?.region ?? "Remote";

/** How the site groups countries. Regions above only decide which data file a job is stored in. */
export const CONTINENTS = ["Europe", "Asia", "Australia & New Zealand", "North America", "Africa"] as const;
export type Continent = (typeof CONTINENTS)[number];
const CONTINENT: Record<Region, Continent | undefined> = {
  "Western Europe": "Europe", Nordics: "Europe", "Southern Europe": "Europe", "Central Europe & Baltics": "Europe", "Rest of Europe": "Europe",
  "East Asia": "Asia", "Southeast Asia": "Asia", "Middle East": "Asia", Africa: "Africa", Oceania: "Australia & New Zealand", Canada: "North America", "United States": "North America", Remote: undefined,
};
/** Undefined for remote jobs that name no country. */
export const continentOf = (code: string): Continent | undefined => CONTINENT[regionOf(code)];
