// name, country, IANA zone. Zones the browser does not know are filtered out at runtime.
const RAW = `Toronto,Canada,America/Toronto
Montreal,Canada,America/Toronto
Ottawa,Canada,America/Toronto
Vancouver,Canada,America/Vancouver
Calgary,Canada,America/Edmonton
Edmonton,Canada,America/Edmonton
Winnipeg,Canada,America/Winnipeg
Regina,Canada,America/Regina
Halifax,Canada,America/Halifax
St. John's,Canada,America/St_Johns
Whitehorse,Canada,America/Whitehorse
New York,United States,America/New_York
Boston,United States,America/New_York
Washington,United States,America/New_York
Miami,United States,America/New_York
Atlanta,United States,America/New_York
Detroit,United States,America/Detroit
Chicago,United States,America/Chicago
Houston,United States,America/Chicago
Dallas,United States,America/Chicago
Austin,United States,America/Chicago
Minneapolis,United States,America/Chicago
Denver,United States,America/Denver
Salt Lake City,United States,America/Denver
Phoenix,United States,America/Phoenix
Los Angeles,United States,America/Los_Angeles
San Francisco,United States,America/Los_Angeles
Seattle,United States,America/Los_Angeles
Portland,United States,America/Los_Angeles
Las Vegas,United States,America/Los_Angeles
Anchorage,United States,America/Anchorage
Honolulu,United States,Pacific/Honolulu
Mexico City,Mexico,America/Mexico_City
Guadalajara,Mexico,America/Mexico_City
Monterrey,Mexico,America/Monterrey
Tijuana,Mexico,America/Tijuana
Cancún,Mexico,America/Cancun
Havana,Cuba,America/Havana
Kingston,Jamaica,America/Jamaica
San Juan,Puerto Rico,America/Puerto_Rico
Santo Domingo,Dominican Republic,America/Santo_Domingo
Guatemala City,Guatemala,America/Guatemala
San José,Costa Rica,America/Costa_Rica
Panama City,Panama,America/Panama
Bogotá,Colombia,America/Bogota
Medellín,Colombia,America/Bogota
Lima,Peru,America/Lima
Quito,Ecuador,America/Guayaquil
Caracas,Venezuela,America/Caracas
La Paz,Bolivia,America/La_Paz
Santiago,Chile,America/Santiago
Buenos Aires,Argentina,America/Argentina/Buenos_Aires
Montevideo,Uruguay,America/Montevideo
Asunción,Paraguay,America/Asuncion
São Paulo,Brazil,America/Sao_Paulo
Rio de Janeiro,Brazil,America/Sao_Paulo
Brasília,Brazil,America/Sao_Paulo
Manaus,Brazil,America/Manaus
Nuuk,Greenland,America/Nuuk
Reykjavík,Iceland,Atlantic/Reykjavik
Azores,Portugal,Atlantic/Azores
London,United Kingdom,Europe/London
Manchester,United Kingdom,Europe/London
Edinburgh,United Kingdom,Europe/London
Dublin,Ireland,Europe/Dublin
Lisbon,Portugal,Europe/Lisbon
Madrid,Spain,Europe/Madrid
Barcelona,Spain,Europe/Madrid
Paris,France,Europe/Paris
Brussels,Belgium,Europe/Brussels
Amsterdam,Netherlands,Europe/Amsterdam
Luxembourg,Luxembourg,Europe/Luxembourg
Zurich,Switzerland,Europe/Zurich
Geneva,Switzerland,Europe/Zurich
Bern,Switzerland,Europe/Zurich
Berlin,Germany,Europe/Berlin
Munich,Germany,Europe/Berlin
Frankfurt,Germany,Europe/Berlin
Hamburg,Germany,Europe/Berlin
Vienna,Austria,Europe/Vienna
Prague,Czechia,Europe/Prague
Warsaw,Poland,Europe/Warsaw
Budapest,Hungary,Europe/Budapest
Rome,Italy,Europe/Rome
Milan,Italy,Europe/Rome
Copenhagen,Denmark,Europe/Copenhagen
Oslo,Norway,Europe/Oslo
Stockholm,Sweden,Europe/Stockholm
Helsinki,Finland,Europe/Helsinki
Tallinn,Estonia,Europe/Tallinn
Riga,Latvia,Europe/Riga
Vilnius,Lithuania,Europe/Vilnius
Athens,Greece,Europe/Athens
Istanbul,Turkey,Europe/Istanbul
Bucharest,Romania,Europe/Bucharest
Sofia,Bulgaria,Europe/Sofia
Belgrade,Serbia,Europe/Belgrade
Zagreb,Croatia,Europe/Zagreb
Kyiv,Ukraine,Europe/Kiev
Minsk,Belarus,Europe/Minsk
Moscow,Russia,Europe/Moscow
Saint Petersburg,Russia,Europe/Moscow
Yekaterinburg,Russia,Asia/Yekaterinburg
Novosibirsk,Russia,Asia/Novosibirsk
Vladivostok,Russia,Asia/Vladivostok
Casablanca,Morocco,Africa/Casablanca
Algiers,Algeria,Africa/Algiers
Tunis,Tunisia,Africa/Tunis
Cairo,Egypt,Africa/Cairo
Dakar,Senegal,Africa/Dakar
Abidjan,Côte d'Ivoire,Africa/Abidjan
Accra,Ghana,Africa/Accra
Lagos,Nigeria,Africa/Lagos
Kinshasa,DR Congo,Africa/Kinshasa
Luanda,Angola,Africa/Luanda
Addis Ababa,Ethiopia,Africa/Addis_Ababa
Nairobi,Kenya,Africa/Nairobi
Kampala,Uganda,Africa/Kampala
Kigali,Rwanda,Africa/Kigali
Dar es Salaam,Tanzania,Africa/Dar_es_Salaam
Lusaka,Zambia,Africa/Lusaka
Harare,Zimbabwe,Africa/Harare
Johannesburg,South Africa,Africa/Johannesburg
Cape Town,South Africa,Africa/Johannesburg
Jerusalem,Israel,Asia/Jerusalem
Tel Aviv,Israel,Asia/Jerusalem
Beirut,Lebanon,Asia/Beirut
Amman,Jordan,Asia/Amman
Baghdad,Iraq,Asia/Baghdad
Riyadh,Saudi Arabia,Asia/Riyadh
Jeddah,Saudi Arabia,Asia/Riyadh
Kuwait City,Kuwait,Asia/Kuwait
Doha,Qatar,Asia/Qatar
Dubai,United Arab Emirates,Asia/Dubai
Abu Dhabi,United Arab Emirates,Asia/Dubai
Muscat,Oman,Asia/Muscat
Tehran,Iran,Asia/Tehran
Tbilisi,Georgia,Asia/Tbilisi
Yerevan,Armenia,Asia/Yerevan
Baku,Azerbaijan,Asia/Baku
Kabul,Afghanistan,Asia/Kabul
Tashkent,Uzbekistan,Asia/Tashkent
Almaty,Kazakhstan,Asia/Almaty
Karachi,Pakistan,Asia/Karachi
Lahore,Pakistan,Asia/Karachi
Islamabad,Pakistan,Asia/Karachi
Delhi,India,Asia/Kolkata
Mumbai,India,Asia/Kolkata
Bengaluru,India,Asia/Kolkata
Chennai,India,Asia/Kolkata
Hyderabad,India,Asia/Kolkata
Kolkata,India,Asia/Kolkata
Pune,India,Asia/Kolkata
Colombo,Sri Lanka,Asia/Colombo
Kathmandu,Nepal,Asia/Kathmandu
Dhaka,Bangladesh,Asia/Dhaka
Yangon,Myanmar,Asia/Yangon
Bangkok,Thailand,Asia/Bangkok
Hanoi,Vietnam,Asia/Ho_Chi_Minh
Ho Chi Minh City,Vietnam,Asia/Ho_Chi_Minh
Phnom Penh,Cambodia,Asia/Phnom_Penh
Kuala Lumpur,Malaysia,Asia/Kuala_Lumpur
Singapore,Singapore,Asia/Singapore
Jakarta,Indonesia,Asia/Jakarta
Denpasar,Indonesia,Asia/Makassar
Manila,Philippines,Asia/Manila
Hong Kong,China,Asia/Hong_Kong
Shanghai,China,Asia/Shanghai
Beijing,China,Asia/Shanghai
Shenzhen,China,Asia/Shanghai
Chengdu,China,Asia/Shanghai
Taipei,Taiwan,Asia/Taipei
Seoul,South Korea,Asia/Seoul
Tokyo,Japan,Asia/Tokyo
Osaka,Japan,Asia/Tokyo
Ulaanbaatar,Mongolia,Asia/Ulaanbaatar
Perth,Australia,Australia/Perth
Darwin,Australia,Australia/Darwin
Adelaide,Australia,Australia/Adelaide
Brisbane,Australia,Australia/Brisbane
Sydney,Australia,Australia/Sydney
Canberra,Australia,Australia/Sydney
Melbourne,Australia,Australia/Melbourne
Hobart,Australia,Australia/Hobart
Port Moresby,Papua New Guinea,Pacific/Port_Moresby
Nouméa,New Caledonia,Pacific/Noumea
Auckland,New Zealand,Pacific/Auckland
Wellington,New Zealand,Pacific/Auckland
Chatham Islands,New Zealand,Pacific/Chatham
Suva,Fiji,Pacific/Fiji
Apia,Samoa,Pacific/Apia
Kiritimati,Kiribati,Pacific/Kiritimati
UTC,Coordinated Universal Time,UTC`

export interface Place { name: string; country: string; tz: string }
export const PLACES: Place[] = RAW.split('\n').map((l) => { const [name, country, tz] = l.split(','); return { name, country, tz } })
