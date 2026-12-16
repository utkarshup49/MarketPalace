"""Rules that tag news to stocks: stock groups, news themes, kinds of company news, and name aliases.
All rule-based (no AI). Edit here; the page shows the themes and groups from data/news/rules.js.

A theme is policy, macro or sector news that may name no company (the Bank of Maharashtra case:
a state farm relief package). Each theme lists the stock groups it hits and which way they usually go
(dir: +1 up, -1 down, 0 unclear). The history panel checks how they really moved after past cases.
"""
import re

# ---------------------------------------------------------------- stock groups (NSE symbols)
GROUPS = {
    "psu_banks": ["SBIN", "BANKBARODA", "PNB", "CANBK", "UNIONBANK", "INDIANB", "BANKINDIA", "MAHABANK",
                  "CENTRALBK", "IOB", "UCOBANK", "PSB"],
    "pvt_banks": ["HDFCBANK", "ICICIBANK", "KOTAKBANK", "AXISBANK", "INDUSINDBK", "FEDERALBNK", "IDFCFIRSTB",
                  "BANDHANBNK", "RBLBANK", "AUBANK", "KARURVYSYA", "CUB", "J&KBANK", "IDBI", "CSBBANK",
                  "DCBBANK", "KTKBANK", "SOUTHBANK", "TMB", "DHANBANK", "EQUITASBNK", "UJJIVANSFB", "JSFB"],
    "mfi": ["CREDITACC", "BANDHANBNK", "UJJIVANSFB", "EQUITASBNK", "FUSION", "SATIN", "JSFB", "MUFIN"],
    "nbfc": ["BAJFINANCE", "SHRIRAMFIN", "CHOLAFIN", "M&MFIN", "MUTHOOTFIN", "MANAPPURAM", "LTF", "POONAWALLA",
             "SUNDARMFIN", "ABCAPITAL", "PIRAMALFIN", "IIFL", "TATACAP", "HDBFS", "CGCL", "FIVESTAR", "SBFC",
             "SAMMAANCAP", "JIOFIN", "UGROCAP", "PAISALO", "NORTHARC", "FEDFINA"],
    "housing_fin": ["LICHSGFIN", "PNBHOUSING", "BAJAJHFL", "CANFINHOME", "AAVAS", "APTUS", "HOMEFIRST",
                    "AADHARHFC", "INDIASHLTR", "HUDCO"],
    "gold_fin": ["MUTHOOTFIN", "MANAPPURAM", "IIFL"],
    "psu_lenders": ["PFC", "RECLTD", "IRFC", "IREDA", "HUDCO", "IFCI"],
    "insurers": ["LICI", "SBILIFE", "HDFCLIFE", "ICICILIFE", "ICICIGI", "STARHEALTH", "NIVABUPA", "GODIGIT",
                 "NIACL", "GICRE", "CANHLIFE", "MFSL"],
    "cap_markets": ["BSE", "MCX", "CDSL", "ANGELONE", "CAMS", "KFINTECH", "MOTILALOFS", "NUVAMA", "IIFLCAPS",
                    "GROWW", "SHAREINDIA", "SMCGLOBAL", "GEOJITFSL", "CHOICEIN"],
    "amc": ["HDFCAMC", "NAM-INDIA", "ABSLAMC", "UTIAMC", "360ONE", "ANANDRATHI", "NUVAMA"],
    "it": ["TCS", "INFY", "HCLTECH", "WIPRO", "TECHM", "LTM", "PERSISTENT", "COFORGE", "MPHASIS", "LTTS",
           "KPITTECH", "TATAELXSI", "TATATECH", "OFSS", "HEXT", "BSOFT", "CYIENT", "SONATSOFTW", "ZENSARTECH",
           "MASTEK", "HAPPSTMNDS", "ECLERX", "INTELLECT", "FSL", "BBOX", "NEWGEN", "SASKEN", "RSYSTEMS", "LATENTVIEW"],
    "pharma": ["SUNPHARMA", "DRREDDY", "CIPLA", "DIVISLAB", "LUPIN", "AUROPHARMA", "ZYDUSLIFE", "TORNTPHARM",
               "ALKEM", "GLENMARK", "BIOCON", "IPCALAB", "GRANULES", "LAURUSLABS", "NATCOPHARM", "AJANTPHARM",
               "GLAND", "MANKIND", "ABBOTINDIA", "WOCKPHARMA", "PPLPHARMA", "MARKSANS", "STAR", "ALIVUS",
               "JUBLPHARMA", "SYNGENE", "NEULANDLAB", "EMCURE", "CAPLIPOINT", "APLLTD", "INDOCO", "SOLARA"],
    "omc": ["BPCL", "HINDPETRO", "IOC", "MRPL", "CHENNPETRO"],
    "upstream": ["ONGC", "OIL", "HINDOILEXP", "ANTELOPUS"],
    "city_gas": ["IGL", "MGL", "ATGL", "GUJGASLTD", "GAIL", "PETRONET"],
    "paints": ["ASIANPAINT", "BERGEPAINT", "INDIGOPNTS", "JSWDULUX", "SHALPAINTS", "SIRCA"],
    "airlines": ["INDIGO"],
    "tyres": ["MRF", "APOLLOTYRE", "CEATLTD", "JKTYRE", "BALKRISIND"],
    "metals": ["TATASTEEL", "JSWSTEEL", "SAIL", "JINDALSTEL", "HINDALCO", "VEDL", "NATIONALUM", "HINDZINC",
               "NMDC", "HINDCOPPER", "JSL", "LLOYDSME", "SHYAMMETL", "GPIL", "SARDAEN", "MOIL", "NSLNISP"],
    "steel": ["TATASTEEL", "JSWSTEEL", "SAIL", "JINDALSTEL", "JSL", "SHYAMMETL", "GPIL", "NSLNISP"],
    "autos": ["MARUTI", "M&M", "TMPV", "TMCV", "BAJAJ-AUTO", "HEROMOTOCO", "EICHERMOT", "TVSMOTOR", "ASHOKLEY",
              "HYUNDAI", "ESCORTS", "FORCEMOT", "OLAELEC", "ATHERENERG"],
    "tractors": ["M&M", "ESCORTS"],
    "realty": ["DLF", "GODREJPROP", "LODHA", "PRESTIGE", "OBEROIRLTY", "PHOENIXLTD", "BRIGADE", "SOBHA",
               "SIGNATURE", "ANANTRAJ", "MAHLIFE", "SUNTECK", "KOLTEPATIL"],
    "cement": ["ULTRACEMCO", "AMBUJACEM", "ACC", "SHREECEM", "DALBHARAT", "JKCEMENT", "RAMCOCEM", "NUVOCO",
               "JKLAKSHMI", "INDIACEM", "JSWCEMENT"],
    "defence": ["HAL", "BEL", "BDL", "MAZDOCK", "COCHINSHIP", "GRSE", "BEML", "DATAPATTNS", "SOLARINDS",
                "ZENTEC", "PARAS", "ASTRAMICRO", "MIDHANI", "APOLLO", "MTARTECH", "IDEAFORGE", "PREMEXPLN"],
    "railways": ["IRFC", "RVNL", "IRCON", "RAILTEL", "IRCTC", "TITAGARH", "TEXRAIL", "JWL", "RITES", "CONCOR"],
    "power": ["NTPC", "POWERGRID", "TATAPOWER", "ADANIPOWER", "JSWENERGY", "NHPC", "SJVN", "TORNTPOWER", "CESC",
              "NLCINDIA", "IEX", "PTC"],
    "renewables": ["ADANIGREEN", "NTPCGREEN", "SUZLON", "INOXWIND", "WAAREEENER", "PREMIERENE", "ACMESOLAR",
                   "IREDA", "BORORENEW", "KPIGREEN", "WEBELSOLAR", "SWSOLAR", "VIKRAMSOLR"],
    "power_equip": ["SIEMENS", "ABB", "CGPOWER", "BHEL", "POWERINDIA", "GVT&D", "TARIL", "VOLTAMP", "KEC",
                    "KPIL", "ENRIN", "HBLENGINE", "APARINDS"],
    "sugar": ["BALRAMCHIN", "EIDPARRY", "TRIVENI", "DHAMPURSUG", "DWARKESH", "AVADHSUGAR", "UTTAMSUGAR",
              "DALMIASUG", "ANDHRSUGAR", "DBOL", "PRAJIND"],
    "fertilisers": ["CHAMBLFERT", "COROMANDEL", "FACT", "RCF", "GSFC", "GNFC", "PARADEEP", "DEEPAKFERT"],
    "agrochem": ["UPL", "PIIND", "BAYERCROP", "SUMICHEM", "RALLIS", "DHANUKA", "SHARDACROP", "IPL", "NACLIND"],
    "telecom": ["BHARTIARTL", "BHARTIHEXA", "INDUSTOWER", "TATACOMM", "IDEA", "MTNL", "TTML"],
    "jewellery": ["TITAN", "KALYANKJIL", "SENCO", "THANGAMAYL", "PNGJL", "SKYGOLD", "SHANTIGOLD", "BLUESTONE"],
    "tobacco": ["ITC", "GODFRYPHLP", "VSTIND"],
    "liquor": ["UNITDSPR", "RADICO", "UBL", "ABDL", "TI", "GLOBUSSPR", "SULA"],
    "fmcg": ["HINDUNILVR", "ITC", "NESTLEIND", "BRITANNIA", "DABUR", "MARICO", "GODREJCP", "COLPAL",
             "TATACONSUM", "EMAMILTD", "PATANJALI", "JYOTHYLAB", "BAJAJCON", "AWL", "VBL"],
    "textile_export": ["KPRMILL", "WELSPUNLIV", "TRIDENT", "VTL", "GOKEX", "PGIL", "ICIL", "ARVIND",
                       "HIMATSEIDE", "SPAL", "KITEX", "NITINSPIN"],
    "shrimp": ["AVANTIFEED", "APEX"],
    "ems": ["DIXON", "KAYNES", "AMBER", "SYRMA", "PGEL", "CYIENTDLM", "AVALON", "EPACK", "OPTIEMUS", "NETWEB"],
    "hotels": ["INDHOTEL", "EIHOTEL", "ITCHOTELS", "LEMONTREE", "CHALET", "THELEELA", "SAMHI", "JUNIPER", "MHRIL"],
    "aviation_travel": ["INDIGO", "GMRAIRPORT", "IRCTC", "THOMASCOOK", "YATRA", "IXIGO", "TBOTEK"],
    "shipping_ports": ["ADANIPORTS", "JSWINFRA", "SCI", "GESHIP", "GPPL", "COCHINSHIP", "MAZDOCK", "GRSE"],
    "infra_epc": ["LT", "NCC", "KPIL", "KEC", "AFCONS", "PNCINFRA", "HGINFRA", "ASHOKA", "DBL", "CEIGALL",
                  "NBCC", "ENGINERSIN", "IRCON", "RVNL", "PATELENG", "AHLUCONT"],
    "coal_mining": ["COALINDIA", "NMDC", "GMDCLTD", "MOIL", "SANDUMA"],
    "ethanol": ["BALRAMCHIN", "EIDPARRY", "TRIVENI", "DHAMPURSUG", "PRAJIND", "TRUALT", "INDIAGLYCO", "GLOBUSSPR"],
    "edible_oil": ["AWL", "PATANJALI", "GAEL"],
    "rice_export": ["LTFOODS", "KRBL", "GRMOVER"],
    "hospitals": ["APOLLOHOSP", "MAXHEALTH", "FORTIS", "MEDANTA", "NH", "KIMS", "ASTERDM", "RAINBOW", "YATHARTH"],
    "qsr_consumer": ["JUBLFOOD", "DEVYANI", "SAPPHIRE", "WESTLIFE", "RBA", "TRENT", "DMART", "ETERNAL", "SWIGGY"],
    "online_gaming": ["NAZARA", "DELTACORP"],
    "chemicals_china": ["SRF", "NAVINFLUOR", "DEEPAKNTR", "AARTIIND", "ATUL", "CLEAN", "FLUOROCHEM", "PIIND",
                        "TATACHEM", "VISHNU", "NEOGEN", "BALAMINES", "ALKYLAMINE"],
}

GROUP_NAMES = {
    "psu_banks": "PSU banks", "pvt_banks": "Private banks", "mfi": "Microfinance lenders", "nbfc": "NBFCs",
    "housing_fin": "Housing finance", "gold_fin": "Gold loan companies", "psu_lenders": "PSU lenders",
    "insurers": "Insurers", "cap_markets": "Brokers and exchanges", "amc": "Mutual fund AMCs", "it": "IT services",
    "pharma": "Pharma", "omc": "Oil marketing and refiners", "upstream": "Oil producers", "city_gas": "Gas companies",
    "paints": "Paints", "airlines": "Airlines", "tyres": "Tyres", "metals": "Metals", "steel": "Steel",
    "autos": "Auto makers", "tractors": "Tractors", "realty": "Real estate", "cement": "Cement", "defence": "Defence",
    "railways": "Railway stocks", "power": "Power utilities", "renewables": "Renewable energy",
    "power_equip": "Power equipment", "sugar": "Sugar", "fertilisers": "Fertilisers", "agrochem": "Agrochemicals",
    "telecom": "Telecom", "jewellery": "Jewellers", "tobacco": "Cigarettes", "liquor": "Liquor", "fmcg": "FMCG",
    "textile_export": "Textile exporters", "shrimp": "Shrimp exporters", "ems": "Electronics makers (EMS)",
    "hotels": "Hotels", "aviation_travel": "Travel and airports", "shipping_ports": "Ports and shipping",
    "infra_epc": "Infra and construction", "coal_mining": "Mining", "ethanol": "Ethanol makers",
    "edible_oil": "Edible oil", "rice_export": "Rice exporters", "hospitals": "Hospitals",
    "qsr_consumer": "Retail, food delivery and QSR", "online_gaming": "Gaming", "chemicals_china": "Specialty chemicals",
}

# Banks with large business in one state: a state-specific story weights them first.
STATE_BANKS = {
    "maharashtra": ["MAHABANK"], "punjab": ["PSB", "PNB"], "jammu|kashmir": ["J&KBANK"],
    "karnataka": ["KTKBANK", "CANBK", "UNIONBANK"], "tamil nadu": ["CUB", "KARURVYSYA", "TMB", "INDIANB", "IOB"],
    "kerala": ["FEDERALBNK", "SOUTHBANK", "CSBBANK", "DHANBANK"], "west bengal|bengal": ["UCOBANK", "BANDHANBNK"],
    "gujarat": ["BANKBARODA"], "telangana|andhra": ["UNIONBANK", "SBIN"], "uttar pradesh": ["PNB", "BANKBARODA"],
}

# ---------------------------------------------------------------- themes (news that may name no company)
# rx is matched against the headline (case-insensitive). Every hit list: (group or SYMBOL, dir).
T = lambda i, name, rx, hits, note="": {"id": i, "name": name, "rx": rx, "hits": hits, "note": note}
THEMES = [
    T("farm_relief", "Farm loan waiver / farmer relief",
      r"(loan|debt|crop|farm\w*|kisan)\W+(?:\w+\W+){0,2}(waiver|write[- ]?off|relief package|relief)|waive[sd]?\W+(?:\w+\W+){0,3}(farm|crop|agri)\w*\W+loans?|drought relief",
      [("psu_banks", -1), ("mfi", -1), ("tractors", 1)],
      "Waivers delay repayments and raise bad loans for banks with big farm books, most for the state's own bank."),
    T("rbi_cut", "RBI rate cut", r"\b(rbi|repo|mpc)\b.*\b(cuts?|slash\w*|lowers?|reduc\w+)\b",
      [("pvt_banks", 1), ("psu_banks", 1), ("nbfc", 1), ("housing_fin", 1), ("realty", 1), ("autos", 1)]),
    T("rbi_hike", "RBI rate hike", r"\b(rbi|repo|mpc)\b.*\b(hikes?|raises?|increases?)\b",
      [("nbfc", -1), ("housing_fin", -1), ("realty", -1), ("autos", -1)]),
    T("rbi_curbs", "RBI curbs on lending", r"\brbi\b.*\b(risk weights?|curbs? on|tightens?|unsecured loans?|bars?|bans?)\b",
      [("nbfc", -1), ("mfi", -1), ("pvt_banks", -1)]),
    T("mfi_stress", "Microfinance stress", r"microfinance|\bmfi\b",
      [("mfi", -1)]),
    T("crude_up", "Crude oil prices up",
      r"(crude|brent|oil price\w*)\W+(?:\w+\W+){0,3}(jump\w*|surg\w*|ris\w+|spik\w*|soar\w*|rall\w*|climb\w*|highest|\$9\d|\$1\d\d)",
      [("omc", -1), ("paints", -1), ("airlines", -1), ("tyres", -1), ("upstream", 1)]),
    T("crude_down", "Crude oil prices down",
      r"(crude|brent|oil price\w*)\W+(?:\w+\W+){0,3}(fall\w*|drop\w*|slump\w*|plung\w*|tumbl\w*|crash\w*|declin\w*|lowest|slid\w*)",
      [("omc", 1), ("paints", 1), ("airlines", 1), ("tyres", 1), ("upstream", -1)]),
    T("windfall", "Windfall tax / fuel duty change", r"windfall|excise duty on (petrol|diesel|fuel)|special additional excise",
      [("upstream", -1), ("omc", 0)]),
    T("rupee_weak", "Rupee falls", r"rupee\W+(?:\w+\W+){0,3}(fall\w*|slump\w*|hits? (a )?(record|all[- ]time) low|weaken\w*|plung\w*|breach\w*)",
      [("it", 1), ("pharma", 1), ("omc", -1)]),
    T("us_tariff", "US tariffs on India", r"(tariff|duty|duties)\b.*\b(us|u\.s\.|trump|america\w*)\b|\b(us|trump)\b.*\btariff",
      [("textile_export", -1), ("shrimp", -1), ("pharma", -1), ("it", -1), ("chemicals_china", -1)]),
    T("h1b", "US visa rules (H-1B)", r"h-?1b|visa fee|outsourcing (tax|bill)|hire act",
      [("it", -1)]),
    T("us_pharma", "US drug pricing / pharma tariffs", r"(pharma|drug|generic)\w*\b.*\b(tariff|pricing|price cut|most favou?red)",
      [("pharma", -1)]),
    T("gold_up", "Gold price jump", r"gold (price|rate)s?\W+(?:\w+\W+){0,3}(record|jump\w*|surg\w*|soar\w*|rall\w*|all[- ]time high)",
      [("gold_fin", 1), ("jewellery", 0)]),
    T("gold_duty", "Gold import duty change", r"(import|customs) duty\b.*\bgold|gold\b.*\b(import|customs) duty",
      [("jewellery", 0)]),
    T("cig_tax", "Tax on cigarettes", r"(cigarette|tobacco)\w*\b.*\b(tax|gst|cess|excise|duty)|(tax|gst|cess|excise|duty)\b.*\b(cigarette|tobacco)",
      [("tobacco", -1)]),
    T("sugar_policy", "Sugar / ethanol policy", r"sugar (export|price|mrp|msp|quota)|ethanol (price|blending|procurement)|(export|msp)\b.*\bsugar",
      [("sugar", 1), ("ethanol", 1)]),
    T("rice_policy", "Rice export rules", r"(rice|basmati)\b.*\b(export|ban|duty|mep)\b|\bexport\b.*\b(rice|basmati)",
      [("rice_export", 0)]),
    T("edible_oil_duty", "Edible oil import duty", r"edible oil\b.*\bduty|duty\b.*\bedible oil|palm oil\b.*\bduty",
      [("edible_oil", 0)]),
    T("fert_subsidy", "Fertiliser subsidy", r"fertili[sz]er\w*\b.*\b(subsidy|nbs|urea price)|nutrient based subsidy",
      [("fertilisers", 1)]),
    T("monsoon_weak", "Weak monsoon / drought", r"(monsoon|rainfall)\b.*\b(deficien\w*|weak|below[- ]normal|delay\w*|el nino|deficit)",
      [("fmcg", -1), ("tractors", -1), ("agrochem", -1), ("fertilisers", -1)]),
    T("monsoon_good", "Good monsoon forecast", r"(monsoon|rainfall)\b.*\b(above[- ]normal|normal|surplus|good)\b",
      [("fmcg", 1), ("tractors", 1), ("agrochem", 1), ("fertilisers", 1)]),
    T("defence_orders", "Defence orders / budget", r"defen[cs]e\b.*\b(order|contract|budget|procure\w*|dac|approv\w*|export)|\bdac\b.*\bapprov",
      [("defence", 1)]),
    T("border_tension", "War / border tension", r"(pakistan|china|border|ceasefire)\b.*\b(tension|attack|strike|clash|war|escalat\w*)|operation sindoor|\bwar\b",
      [("defence", 1), ("aviation_travel", -1)]),
    T("rail_capex", "Railway budget / orders", r"railway\w*\b.*\b(budget|capex|order|contract|tender|allocation)|vande bharat|\bkavach\b",
      [("railways", 1)]),
    T("infra_capex", "Govt capex / infra spending", r"(govt|government|budget|centre|union|nhai|ministry)\b.*\b(capex|capital expenditure|infra\w* spending|infrastructure push)\b",
      [("infra_epc", 1), ("cement", 1), ("power_equip", 1)]),
    T("steel_duty", "Steel import duty / safeguard", r"(steel)\b.*\b(safeguard|anti[- ]dumping|import duty|import curbs?)",
      [("steel", 1)]),
    T("china_stimulus", "China stimulus / metal prices", r"china\b.*\b(stimulus|rate cut)|(copper|aluminium|aluminum|zinc|iron ore|metal) prices?\W+(?:\w+\W+){0,3}(jump\w*|surg\w*|soar\w*|rall\w*|record)",
      [("metals", 1)]),
    T("antidumping_chem", "Anti-dumping duty on chemicals", r"anti[- ]dumping\b(?!.*steel)",
      [("chemicals_china", 1)]),
    T("telecom_tariff", "Mobile tariff hike", r"(tariff|recharge|plan)\w*\b.*\b(hike|increase|raise)\b.*\b(jio|airtel|vodafone|telecom|mobile)|(jio|airtel|vodafone|telecom)\b.*\btariff",
      [("telecom", 1)]),
    T("agr_dues", "Telecom AGR dues / spectrum", r"\bagr\b|spectrum (dues|auction|payment)",
      [("telecom", 0)]),
    T("fno_curbs", "SEBI F&O curbs", r"\b(sebi)\b.*\b(f&o|derivative\w*|options?|weekly expir\w*|futures)\b|\b(f&o|weekly expir\w*)\b.*\b(curb|rule|norm|restrict\w*)",
      [("cap_markets", -1)]),
    T("insurance_gst", "GST on insurance", r"\bgst\b.*\binsurance (premium|polic)\w*|insurance (premium|polic)\w*\b.*\bgst\b",
      [("insurers", 1)]),
    T("gst_cut", "GST rate cut", r"\bgst\b.*\b(cut|reduc\w*|lower\w*|rationali[sz]\w*|slash\w*)|\bgst (2\.0|reform)",
      [("autos", 1), ("fmcg", 1), ("cement", 1), ("qsr_consumer", 1)]),
    T("pli", "PLI scheme / electronics push", r"\bpli\b|production[- ]linked incentive|electronics component\w* (scheme|manufacturing)",
      [("ems", 1)]),
    T("solar_policy", "Solar / renewable policy", r"(solar|renewable|green energy|wind)\b.*\b(policy|duty|almm|scheme|tender|target|auction)",
      [("renewables", 1)]),
    T("power_demand", "Power demand / coal supply", r"(power|electricity) demand|peak demand|coal (shortage|supply|stock)",
      [("power", 1), ("coal_mining", 1)]),
    T("gaming_ban", "Online gaming tax / ban", r"(online|real[- ]money) gam\w*\b.*\b(ban|gst|tax|bill|curb)",
      [("online_gaming", -1)]),
    T("realty_rules", "Housing / real estate policy", r"(home loan|housing|real estate|stamp duty)\b.*\b(rate|policy|cut|hike|rules|demand)",
      [("realty", 0), ("housing_fin", 0)]),
    T("psu_disinvest", "Govt stake sale / OFS", r"\bofs\b|offer for sale|disinvest\w*|stake sale\b.*\b(govt|government|centre)|(govt|government|centre)\b.*\bstake sale",
      [], "Hits only the company named; usually falls toward the OFS price."),
]

# ---------------------------------------------------------------- kinds of company news
# (id, name, regex on headline, usual direction)
K = lambda i, name, rx, d: {"id": i, "name": name, "rx": rx, "dir": d}
KINDS = [
    K("tips", "Stock tips / lists", r"\bamong \d+ (stocks|companies|shares)|\b\d+ (stocks|shares|companies) (to|that|with|showing|hitting|closing|for|on)\b|stocks? to (buy|sell|watch|track)|\btop \d+ (stocks|picks)|target price|price target|stop[- ]loss|buy or sell|buy, (hold|sell)|should you (buy|sell)|multibagger|technical pick|\bdo you own\b", 0),
    K("fda_bad", "US FDA warning / observations", r"(usfda|us fda|\bfda\b).*(warning letter|observation|form 483|import alert|oai|ban)|(warning letter|import alert|form 483)", -1),
    K("fda_good", "US FDA approval", r"(usfda|us fda|\bfda\b).*(approv\w*|nod|clearance|eir|vai|clean)|(approval|nod) from (the )?(us ?fda|usfda)", 1),
    K("raid", "Raid / probe / fraud", r"\b(raid\w*|searches|probe|fraud|ed |cbi|income tax (dept|department|search)|forensic audit|money laundering|scam|irregularit\w*)\b", -1),
    K("penalty", "Penalty / regulator order", r"\b(penalt\w*|fined|fines? of|imposes? (a )?fine|show[- ]cause|sebi order|tax demand|gst (notice|demand)|demand notice|rbi (imposes|bars|restricts|action)|restrictions? on)\b", -1),
    K("order_win", "Order win / contract", r"\b(bags?|bagged|wins?|won|secures?|secured|receives?|received|bagging|bag)\b.*\b(orders?|contracts?|deal|project|tender|LoA|letter of award)\b|\border (win|book|inflow)\b", 1),
    K("results_good", "Strong results", r"\b(profits?|pat|net income|earnings|revenues?|ebitda)\b\W+(?:\w+\W+){0,4}(jump\w*|surg\w*|soar\w*|ris\w+|grow\w*|rose|up \d|doubl\w*|beats?|zoom\w*|climb\w*|spurt\w*|higher)|(beats?|tops?) (estimates|expectations|street)", 1),
    K("results_bad", "Weak results", r"\b(profits?|pat|net income|earnings|revenues?|ebitda)\b\W+(?:\w+\W+){0,4}(fall\w*|drop\w*|declin\w*|slump\w*|plung\w*|tumbl\w*|dip\w*|shrink\w*|miss\w*|down \d|lower|contract\w*)|(?<!stop[- ])(?<!stop )\b(net )?loss\b|(miss\w*) (estimates|expectations|street)", -1),
    K("results", "Quarterly results", r"\b(q[1-4]|quarter\w*|results?|earnings)\b", 0),
    K("guidance_cut", "Guidance cut", r"(guidance|outlook|forecast)\b.*\b(cut|lower\w*|slash\w*|trim\w*|reduc\w*)|(cuts?|lowers?|trims?) .*(guidance|outlook)", -1),
    K("guidance_up", "Guidance raised", r"(guidance|outlook|forecast)\b.*\b(rais\w*|upgrad\w*|hike\w*|increas\w*)|(raises?|ups?) .*(guidance|outlook)", 1),
    K("downgrade", "Rating / broker downgrade", r"\bdowngrad\w*|\bcut (to )?(sell|reduce|underweight)|target (price )?cut|\bsell rating\b|\bunderweight\b", -1),
    K("upgrade", "Rating / broker upgrade", r"\bupgrad\w*|\b(buy|overweight|outperform) rating\b|target (price )?(raised|hike)|initiates? (coverage|with buy)", 1),
    K("block_deal", "Block deal / stake sale", r"block deal|bulk deal|stake sale|sells? (\d+(\.\d+)?% )?stake|offloads?|\bofs\b|offer for sale|promoters? (sell|trim|cut|pare)\w*", -1),
    K("pledge", "Promoter pledge", r"\bpledge\w*", -1),
    K("stake_buy", "Promoter / investor buys stake", r"(promoter|investor|fund|lic|mf)\w*\b.*\b(buy\w*|acquir\w*|hike\w*|rais\w*) (\w+ )?stake|stake (hike|increase)", 1),
    K("acquisition", "Acquisition / merger", r"\b(acquir\w*|acquisition|merger|merge|amalgamation|takeover|demerger|buyout|open offer)\b", 0),
    K("exit", "Top management exit", r"\b(resign\w*|steps? down|quits?|exit\w*|sacked|ousted)\b.*\b(ceo|cfo|md|chairman|chief|director|head)|\b(ceo|cfo|md|chairman)\b.*\b(resign\w*|steps? down|quits?)", -1),
    K("fundraise", "Fund raise (QIP / rights / preferential)", r"\b(qip|rights issue|preferential (issue|allotment)|fund ?rais\w*|raise[sd]? (rs|₹|\$)|ncd)\b", 0),
    K("buyback", "Buyback", r"\bbuy[- ]?back\b", 1),
    K("bonus_split", "Bonus / split / dividend", r"\b(bonus (issue|shares?)|stock split|split|special dividend|dividend)\b", 1),
    K("incident", "Plant fire / shutdown / strike", r"\b(fire|blast|explosion|shut ?down|strike|lockout|halt\w*|suspend\w* (operations|production))\b", -1),
    K("deal", "Partnership / MoU / launch", r"\b(partner\w*|tie[- ]up|mou|joint venture|\bjv\b|launch\w*|collaborat\w*|agreement)\b", 1),
    K("capacity", "Capacity expansion / capex", r"\b(capacity|expansion|new plant|commission\w*|capex)\b", 1),
    K("default", "Default / insolvency", r"\b(default\w*|insolven\w*|nclt|bankrupt\w*|ibc)\b", -1),
    K("listing", "IPO / listing", r"\b(ipo|listing|lists? at|debut)\b", 0),
    K("big_down", "Stock falls sharply", r"(shares?|stocks?|scrip)\W+(?:\w+\W+){0,4}(fall\w*|drop\w*|plung\w*|crash\w*|tank\w*|slump\w*|tumbl\w*|slid\w*|sink\w*|sank|lower circuit|hit \d+% lower)", -1),
    K("big_up", "Stock jumps", r"(shares?|stocks?|scrip)\W+(?:\w+\W+){0,4}(jump\w*|surg\w*|soar\w*|rall\w*|zoom\w*|spik\w*|skyrocket\w*|upper circuit|ris\w+|gain\w*)", 1),
]

# NSE filing categories ("desc") -> kind id. Unlisted categories are routine and dropped.
NSE_DESC = {
    "Bagging/Receiving of orders/contracts": "order_win", "Awarding of order(s)/contract(s)": "order_win",
    "Acquisition": "acquisition", "Amalgamation/Merger": "acquisition", "Scheme of Arrangement": "acquisition",
    "Public Announcement-Open Offer": "acquisition", "Sale or disposal": "acquisition",
    "Action(s) taken or orders passed": "penalty", "Action(s) initiated or orders passed": "penalty",
    "Pendency of Litigation(s)/dispute(s) or the outcome impacting the Company": "penalty",
    "Resignation of Director/KMP/SMP": "exit", "Resignation": "exit", "Cessation": "exit",
    "Credit Rating- Revision": "rating", "Credit Rating- Downgrade": "rating", "Credit Rating- Upgrade": "rating",
    "Qualified Institutional Placement": "fundraise", "Rights Issue": "fundraise", "Preferential Issue": "fundraise",
    "Issue of Securities": "fundraise", "Buyback": "buyback", "Bonus": "bonus_split", "Sub-division/Split": "bonus_split",
    "Dividend": "bonus_split", "Financial Result Updates": "results", "Outcome of Board Meeting": "board",
    "Clarification - Financial Results": "results", "Corporate Insolvency Resolution Process": "default",
    "Default": "default", "Disclosure of material issue": "material", "Fraud/Default/Arrest": "raid",
    "Capacity addition": "capacity", "Commencement of Commercial Production": "capacity",
    "Product launch": "deal", "Memorandum of Understanding/Agreements": "deal", "Agreements": "deal",
    "Spurt in Volume": "spurt", "Price movement": "spurt", "Delisting": "acquisition",
    "Change in Management": "exit", "Change in Directors/ Key Managerial Personnel/ Auditor/ Compliance Officer/ Share Transfer Agent": None,
}
EXTRA_KINDS = [K("rating", "Credit rating change", "", 0), K("rating_up", "Credit rating upgrade", "", 1),
               K("rating_down", "Credit rating downgrade", "", -1), K("board", "Board meeting outcome", "", 0),
               K("material", "Material event", "", 0), K("spurt", "Exchange asks about price/volume", "", 0),
               K("other", "Other company news", "", 0)]

# Alias fixes: names people use in headlines that differ from the registered company name.
ALIASES = {
    "SBIN": ["SBI", "State Bank"], "LT": ["L&T", "Larsen"], "M&M": ["M&M", "Mahindra and Mahindra", "Mahindra & Mahindra"],
    "HINDUNILVR": ["HUL", "Hindustan Unilever"], "RELIANCE": ["RIL", "Reliance Industries", "Reliance Jio", "Mukesh Ambani"],
    "TCS": ["TCS"], "INFY": ["Infosys"], "MAHABANK": ["Bank of Maharashtra", "Mahabank"], "BANKBARODA": ["Bank of Baroda", "BoB"],
    "PNB": ["PNB", "Punjab National Bank"], "BANKINDIA": ["Bank of India"], "CENTRALBK": ["Central Bank of India", "Central Bank"], "UNIONBANK": ["Union Bank"],
    "BHARTIARTL": ["Airtel", "Bharti Airtel"], "MARUTI": ["Maruti"], "ETERNAL": ["Eternal", "Zomato", "Blinkit"],
    "PAYTM": ["Paytm", "One97"], "NYKAA": ["Nykaa"], "POLICYBZR": ["Policybazaar", "PB Fintech"],
    "TMPV": ["Tata Motors", "Tata Motors PV", "Jaguar Land Rover", "JLR"], "TMCV": ["Tata Motors CV", "Tata Motors commercial"],
    "INDIGO": ["IndiGo", "InterGlobe"], "DMART": ["DMart", "Avenue Supermarts"], "NAUKRI": ["Info Edge", "Naukri"],
    "LICI": ["LIC", "Life Insurance Corporation"], "LICHSGFIN": ["LIC Housing"], "COALINDIA": ["Coal India", "CIL"],
    "ONGC": ["ONGC"], "IOC": ["IOC", "Indian Oil"], "BPCL": ["BPCL"], "HINDPETRO": ["HPCL"], "GAIL": ["GAIL"],
    "HAL": ["HAL", "Hindustan Aeronautics"], "BEL": ["BEL", "Bharat Electronics"], "BHEL": ["BHEL"],
    "SAIL": ["SAIL"], "NTPC": ["NTPC"], "POWERGRID": ["Power Grid"], "PFC": ["PFC", "Power Finance"],
    "RECLTD": ["REC Ltd", "REC Limited"], "IRFC": ["IRFC"], "RVNL": ["RVNL", "Rail Vikas"], "IREDA": ["IREDA"],
    "IRCTC": ["IRCTC"], "BAJFINANCE": ["Bajaj Finance"], "BAJAJ-AUTO": ["Bajaj Auto"], "HDFCBANK": ["HDFC Bank"],
    "ICICIBANK": ["ICICI Bank"], "KOTAKBANK": ["Kotak Mahindra Bank", "Kotak Bank"], "AXISBANK": ["Axis Bank"],
    "INDUSINDBK": ["IndusInd"], "ADANIENT": ["Adani Enterprises"], "ADANIPORTS": ["Adani Ports"],
    "VEDL": ["Vedanta"], "HINDZINC": ["Hindustan Zinc"], "SUNPHARMA": ["Sun Pharma"], "DRREDDY": ["Dr Reddy", "Dr. Reddy"],
    "DIVISLAB": ["Divi's", "Divis Lab"], "MOTHERSON": ["Motherson", "Samvardhana Motherson"], "LTM": ["LTIMindtree", "LTM"],
    "JIOFIN": ["Jio Financial"], "UNITDSPR": ["United Spirits", "Diageo India"], "HYUNDAI": ["Hyundai Motor India"],
    "NAM-INDIA": ["Nippon Life India", "Nippon India AMC"], "GMRAIRPORT": ["GMR Airports"], "SWIGGY": ["Swiggy"],
    "OLAELEC": ["Ola Electric"], "IDEA": ["Vodafone Idea", "Vi "], "YESBANK": ["Yes Bank"], "HDFCLIFE": ["HDFC Life"],
    "SBILIFE": ["SBI Life"], "SBICARD": ["SBI Card"], "ICICIGI": ["ICICI Lombard"], "ICICILIFE": ["ICICI Prudential Life"],
    "TATAPOWER": ["Tata Power"], "TATASTEEL": ["Tata Steel"], "TATACONSUM": ["Tata Consumer"], "TITAN": ["Titan"],
    "NESTLEIND": ["Nestle India"], "ITC": ["ITC"], "WIPRO": ["Wipro"], "HCLTECH": ["HCLTech", "HCL Tech"],
    "TECHM": ["Tech Mahindra"], "GROWW": ["Groww"], "PWL": ["PhysicsWallah", "Physics Wallah"], "URBANCO": ["Urban Company"],
    "LENSKART": ["Lenskart"], "TATACAP": ["Tata Capital"], "LGEINDIA": ["LG Electronics India"], "PINELABS": ["Pine Labs"],
}
# Symbols too common as English words to match in upper case on their own.
SYMBOL_STOP = {"BSE", "OIL", "IT", "NH", "TI", "ACE", "STAR", "CUB", "APEX", "NAVA", "KROSS", "ROUTE", "CELLO",
               "BETA", "CUPID", "IZMO", "TEGA", "PDSL", "EPL", "GNA", "DCW", "PTC", "RAIN", "AZAD", "SULA", "WHEELS",
               "SOBHA", "TRENT", "ATUL", "ASTRAL", "DOMS", "VIJAYA", "SAFARI", "SKIPPER", "CAMPUS", "ENTERO",
               "IPL", "RHIM", "VMM", "FCL", "SBC", "AWL", "KSB", "TCI", "HPL", "DBL", "VTL", "ARIS", "BLS", "EIEL",
               "MOL", "PCBL", "SETL", "SJS", "MSPL", "SPAL", "TMB", "AVL", "BBL", "KDDL", "IKS", "UPL", "HFCL",
               "ITI", "NCC", "CCL", "KEI", "MRF", "ABB", "SRF", "ACC", "DLF", "LT", "BEL", "HAL", "VBL", "CDSL"}
SYMBOL_OK = {"ONGC", "NTPC", "BHEL", "SAIL", "GAIL", "IRFC", "RVNL", "IREDA", "IRCTC", "HUDCO", "NBCC", "NMDC",
             "SJVN", "NHPC", "BPCL", "HPCL", "IOC", "PFC", "BEL", "HAL", "BDL", "BEML", "GRSE", "IRCON", "RITES",
             "MCX", "CDSL", "CAMS", "IEX", "LICI", "SBIN", "MRF", "ABB", "SRF", "ACC", "DLF", "UPL", "HFCL", "ITI",
             "KEI", "PCBL", "CESC", "MTNL", "NLC", "MOIL", "KPIT", "OFSS", "TTML", "RCF", "FACT", "GSFC", "GNFC", "SCI"}

GENERIC = {"india", "industries", "industry", "corporation", "company", "co", "enterprises", "limited", "ltd", "the",
           "of", "and", "&", "(india)", "(i)", "international", "services", "solutions", "technologies", "technology",
           "systems", "holdings", "ventures", "products", "group", "global", "power", "energy", "finance", "bank",
           "pharma", "pharmaceuticals", "laboratories", "labs", "life", "sciences", "chemicals", "engineering",
           "infra", "infrastructure", "projects", "steel", "motors", "auto", "foods", "textiles", "healthcare"}
# Single words that are company names but also plain English in a headline: never matched alone.
COMMON_WORDS = {"eternal", "atul", "astral", "quess", "redtape", "kross", "cello", "safari", "skipper", "campus",
                "entero", "sobha", "star", "route", "apollo", "aster", "bata", "trident", "rain", "cupid", "tips",
                "jash", "kitex", "honasa", "prudent", "zaggle", "latent", "concord", "signature", "anthem", "rubicon",
                "regaal", "nava", "beta", "ather", "vijaya", "ellen", "swan", "lemon", "gland", "delta", "action",
                "network", "premier", "supreme", "precision", "standard", "national", "central", "indian", "global",
                "first", "united", "great", "future", "quality", "dynamic", "universal", "pearl", "time", "jupiter",
                "asian", "bharat", "century", "chennai", "choice", "coffee", "container", "diamond", "engineers", "force",
                "gateway", "galaxy", "gujarat", "krishna", "landmark", "marine", "northern", "patel", "prestige", "prince",
                "rainbow", "shipping", "solar", "state", "thomas", "tourism", "transport", "union", "urban", "wheels",
                "windsor", "panama", "orchid", "sapphire", "sangam", "shakti", "confidence", "goodluck", "paramount",
                "responsive", "renaissance", "quadrant", "ethos", "lloyds", "amber", "atlanta", "avalon", "interarch",
                "sterlite", "hindustan", "jindal", "indigo", "nelcast", "techno", "mangalam", "linde", "pitti", "shanti",
                "sharda", "vikram", "torrent", "welspun", "waaree", "cyient", "deepak", "dalmia", "borosil", "piramal",
                "kirloskar", "raymond", "adani", "bajaj", "godrej", "aeroflex", "alembic", "arvind", "siemens"}


def _clean(name):
    n = re.sub(r"\s+", " ", name.replace(".", " ").replace(",", " ")).strip()
    n = re.sub(r"\b(limited|ltd)\b", "", n, flags=re.I).strip()
    return n


def aliases_for(sym, name):
    """Phrases that, found in a headline, mean this stock."""
    out = set(ALIASES.get(sym, []))
    n = _clean(name)
    out.add(n)
    words = n.split()
    # drop trailing generic words: "Apollo Tyres" stays, "Ashok Leyland" stays, "Coal India" -> keeps full name
    short = list(words)
    while len(short) > 2 and short[-1].lower() in ("india", "(india)", "(i)", "limited", "ltd", "company", "co"):
        short.pop()
    if len(short) >= 2:
        out.add(" ".join(short))  # "Solar Industries India" -> "Solar Industries"
    core = list(words)
    while len(core) > 1 and core[-1].lower() in GENERIC:
        core.pop()
    if core != words and len(core) >= 2:
        out.add(" ".join(core))
    if len(core) == 1 and len(core[0]) >= 5 and core[0].lower() not in COMMON_WORDS and core[0].lower() not in GENERIC:
        out.add(core[0])
    if len(words) >= 2 and words[0].lower() not in GENERIC and words[0].lower() not in COMMON_WORDS and len(words[0]) >= 6 \
            and sym.startswith(words[0][:4].upper()):
        out.add(words[0])  # "Mphasis", "Suzlon Energy" -> "Suzlon"
    if (sym in SYMBOL_OK or (len(sym) >= 4 and sym.isalpha() and sym not in SYMBOL_STOP)) and sym not in SYMBOL_STOP - SYMBOL_OK:
        out.add(sym)  # matched case-sensitively below
    return {a for a in out if a and len(a) >= 3}


BROKERS = re.compile(r"\b(ICICI Direct|ICICI Securities|Kotak (?:Securities|Institutional Equities)|HDFC Securities|Axis Securities|"
                     r"SBI Securities|Motilal Oswal|Nuvama|JM Financial|Anand Rathi|Geojit|IIFL (?:Securities|Capital)|"
                     r"Choice Broking|SMC Global|Prabhudas Lilladher|Emkay|Elara Capital|Bajaj Broking|Angel One)('s)?"
                     r"(?!\s+(?:Financial Services\s+|Wealth\s+|Capital\s+)?(?:shares?|stock|Q[1-4]|results|AMC|IPO))", re.I)
COMMODITY_MCX = re.compile(r"\b(gold|silver|crude|copper|commodit\w*)\b", re.I)


class Matcher:
    """Finds stock symbols in a headline by company name and alias (longest phrase wins)."""

    def __init__(self, universe):
        self.by_phrase = {}
        for sym, name in universe.items():
            for a in aliases_for(sym, name):
                self.by_phrase.setdefault(a, set()).add(sym)
        # an alias claimed by more than 2 stocks is ambiguous: drop it unless it is a full name
        full = {_clean(n) for n in universe.values()}
        self.by_phrase = {a: s for a, s in self.by_phrase.items() if len(s) <= 2 or a in full}
        parts = sorted(self.by_phrase, key=len, reverse=True)
        ci = [re.escape(p) for p in parts if not (p.isupper() and p.replace("&", "").replace("-", "").isalnum())]
        cs = [re.escape(p) for p in parts if p.isupper() and p.replace("&", "").replace("-", "").isalnum()]
        self.rx_ci = re.compile(r"(?<![\w&])(" + "|".join(ci) + r")(?![\w&])", re.I) if ci else None
        self.rx_cs = re.compile(r"(?<![\w&])(" + "|".join(cs) + r")(?![\w&])") if cs else None
        self.lower = {a.lower(): s for a, s in self.by_phrase.items()}

    def find(self, text):
        text = BROKERS.sub(" ", text)
        hits = []
        taken = []
        for rx in (self.rx_ci, self.rx_cs):
            if not rx:
                continue
            for m in rx.finditer(text):
                if any(m.start() < e and m.end() > s for s, e in taken):
                    continue
                syms = self.by_phrase.get(m.group(1)) or self.lower.get(m.group(1).lower()) or set()
                if len(syms) == 1:
                    taken.append((m.start(), m.end()))
                    hits.append((m.start(), next(iter(syms))))
        if re.search(r"\b(GST|GSTAT|input tax|tax credit|SCN|CGST|SGST)\b", text):
            hits = [h for h in hits if h[1] != "ITC"]
        if COMMODITY_MCX.search(text) and not re.search(r"MCX (shares?|stock|Q[1-4])", text):
            hits = [h for h in hits if h[1] != "MCX"]
        seen, out = set(), []
        for _, s in sorted(hits):
            if s not in seen:
                seen.add(s)
                out.append(s)
        return out


_THEME_RX = [(t, re.compile(t["rx"], re.I)) for t in THEMES]
_KIND_RX = [(k, re.compile(k["rx"], re.I)) for k in KINDS]


def themes_in(text):
    return [t["id"] for t, rx in _THEME_RX if rx.search(text)]


def kind_of(text):
    for k, rx in _KIND_RX:
        if rx.search(text):
            return k["id"]
    return "other"


def theme_stocks(theme_id, text, universe):
    """[(sym, dir, why)] for a theme, state banks first when a state is named."""
    t = next(t for t in THEMES if t["id"] == theme_id)
    out, seen = [], set()
    low = text.lower()
    if theme_id == "farm_relief":
        for states, syms in STATE_BANKS.items():
            if re.search(r"\b(" + states + r")\b", low):
                for s in syms:
                    if s in universe and s not in seen:
                        seen.add(s)
                        out.append((s, -1, "state"))
    for g, d in t["hits"]:
        for s in GROUPS.get(g, [g]):
            if s in universe and s not in seen:
                seen.add(s)
                out.append((s, d, g))
    return out


def all_kinds():
    return KINDS + EXTRA_KINDS


def kind_dir(kid):
    return next((k["dir"] for k in all_kinds() if k["id"] == kid), 0)
