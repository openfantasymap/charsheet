# Nocturne sheet data: game terms, starting dots, load, ability NAMES only (no rule text).
# Read off the official v1.2 sheets by hand; the text of abilities is not copied anywhere.

ATTRS = [
    ("guts", "Guts", ["fight", "hunt", "pilot", "scramble"]),
    ("savvy", "Savvy", ["command", "consort", "sneak", "sway"]),
    ("systems", "Systems", ["analyse", "operate", "scan", "hack"]),
]

TRAUMAS = ["cold", "haunted", "obsessed", "paranoid", "reckless", "ruthless", "secretive", "soft", "unstable", "vicious"]

CLADES = [("alien", "Alien"), ("earther_relic", "Earther relic"), ("esoteric_offshoot", "Esoteric offshoot"), ("engineered", "Engineered"), ("uplifted", "Uplifted")]
BACKGROUNDS = [("low_tech", "Low tech"), ("desert", "Desert"), ("agri_world", "Agri-world"), ("water_world", "Water world"), ("orbital", "Orbital"),
               ("craft_born", "Craft-born"), ("urban", "Urban"), ("ice_world", "Ice world"), ("war_torn", "War-torn"), ("prison_world", "Prison world")]
OUTLETS = [("practice", "Practice"), ("nurturing", "Nurturing"), ("seclusion", "Seclusion"), ("communion", "Communion"), ("addiction", "Addiction"),
           ("torpor", "Torpor"), ("weird", "Weird")]

# Standard items, two columns as on the sheet: (key, name, load)
STD_LEFT = [("vicious_blade", "A vicious blade", 1), ("sidearm", "A sidearm", 1), ("unusual_weapon", "An unusual weapon", 1), ("armour", "Armour", 1),
            ("climbing_gear", "Climbing gear", 2), ("tech_tools", "Tech tools", 1), ("hand_scanner", "Hand scanner", 0)]
STD_RIGHT = [("large_weapon", "A large weapon", 2), ("second_sidearm", "A 2nd sidearm", 1), ("pressure_suit", "Pressure suit", 2), ("heavy_armour", "+Heavy armour", 2),
             ("survival_gear", "Survival gear", 2), ("hacking_tools", "Hacking tools", 1), ("torch", "Torch", 0)]

# Playbooks: key, name, starting dots, xp focus (the playbook's own words of its xp trigger: a few words),
# fine items (left column, right column: key, name, load, fine?), ability names.
PLAYBOOKS = [
    {
        "key": "broken", "name": "The Broken", "dots": {"analyse": 1, "operate": 2},
        "xp": {"en": "technical skill or intense analysis", "it": "abilità tecnica o analisi intensa"},
        "items": [[("fine_tech_tools", "Fine tech tools", 1, True), ("fine_survival_gear", "Fine survival gear", 2, True), ("fine_hand_scanner", "Fine hand scanner", 0, True)],
                  [("drone_assistant", "Drone assistant", 0, False), ("utility_belt_1", "Utility belt", 1, False), ("utility_belt_2", "Utility belt", 1, False)]],
        "abilities": [("jury_rig", "Jury Rig"), ("pulling_the_threads", "Pulling the Threads"), ("fractured_mind", "Fractured Mind"),
                      ("carriage_held", "The Carriage Held But Just Ourselves"), ("flesh_is_weak", "The Flesh is Weak"), ("grease_monkey", "Grease Monkey"),
                      ("interface", "Interface"), ("binary_senses", "Binary Senses")],
    },
    {
        "key": "forgotten", "name": "The Forgotten", "dots": {"sneak": 2, "hack": 1},
        "xp": {"en": "stealth or misdirection", "it": "furtività o depistaggio"},
        "items": [[("fine_subtle_weapon", "Fine subtle weapon", 1, True), ("fine_stealth_suit", "Fine stealth suit", 2, True), ("full_spectrum_optics", "Full-spectrum optics", 1, False)],
                  [("fine_bypass_chip", "Fine bypass chip", 0, True), ("concealed_sidearm", "Concealed sidearm", 0, False), ("knockout_gas", "Knockout gas", 1, False)]],
        "abilities": [("blank", "Blank"), ("mind_hack", "Mind-Hack"), ("mercurial", "Mercurial"), ("walking_corpse", "Walking Corpse"), ("zero_history", "Zero History"),
                      ("tabula_rasa", "Tabula Rasa"), ("subtle_knife", "The Subtle Knife"), ("scrubbed_emotions", "Scrubbed Emotions")],
    },
    {
        "key": "killer", "name": "The Killer", "dots": {"fight": 2, "command": 1},
        "xp": {"en": "violence or coercion", "it": "violenza o coercizione"},
        "items": [[("fine_hand_weapon", "Fine hand weapon / sidearm", 1, True), ("fine_heavy_weapon", "Fine heavy weapon", 2, True), ("scary_weapon", "Scary weapon / tool", 1, False)],
                  [("hidden_blades", "A mass of hidden blades", 0, False), ("explosives", "Bandolier of explosives", 1, False), ("war_shell", "Ancient war-shell", 0, True)]],
        "abilities": [("master_tactician", "Master Tactician"), ("hardened_killer", "Hardened Killer"), ("scary", "Scary Motherfucker"), ("goliath", "Goliath"),
                      ("serial", "Serial"), ("smell_of_napalm", "The Smell of Napalm"), ("laser_focus", "Laser Focus"), ("possessor", "Possessor")],
    },
    {
        "key": "outlaw", "name": "The Outlaw", "dots": {"hunt": 2, "hack": 1},
        "xp": {"en": "tracking or violence", "it": "inseguimento o violenza"},
        "items": [[("fine_antique_sidearm", "Fine antique sidearm", 1, True), ("fine_coilgun", "Fine coilgun", 2, True), ("manacles", "Manacles & cable ties", 1, False)],
                  [("game_set", "Primitive game set", 1, False), ("holdout_pistol", "Concealed holdout pistol", 0, False), ("fine_unusual_weapon", "Fine unusual weapon", 1, True)]],
        "abilities": [("from_hells_heart", "From Hell’s Heart"), ("blood_in_the_water", "Blood in the Water"), ("thick_as_thieves", "Thick as Thieves"), ("reflexes", "Reflexes"),
                      ("monomania", "Monomania"), ("implacable", "Implacable"), ("hard_target", "Hard Target"), ("smooth_operator", "Smooth Operator")],
    },
    {
        "key": "pilot", "name": "The Pilot", "dots": {"pilot": 2, "analyse": 1},
        "xp": {"en": "calculation or the operational capabilities of your craft", "it": "calcolo o le capacità operative della vostra nave"},
        "items": [[("fine_sidearm", "Fine sidearm", 1, True), ("fine_flight_suit", "Fine flight suit", 2, True), ("system_charts", "System charts", 1, False)],
                  [("radiation_meds", "Radiation meds", 0, False), ("craft_schematics", "Craft schematics", 1, False), ("fine_personal_craft", "Fine personal craft", 0, True)]],
        "abilities": [("symbiosis", "Symbiosis"), ("orbital_ballet", "Orbital Ballet"), ("odin", "ODIN"), ("red_leader", "Red Leader"), ("comforting_darkness", "Comforting Darkness"),
                      ("one_with_the_void", "One With the Void"), ("slowed_metabolism", "Slowed Metabolism"), ("close_to_the_metal", "Close to the Metal")],
    },
    {
        "key": "witch", "name": "The Witch", "dots": {"sway": 1, "hack": 2},
        "xp": {"en": "manipulation or mayhem", "it": "manipolazione o caos"},
        "items": [[("fine_vicious_blade", "Fine vicious blade", 1, True), ("ancient_pressure_suit", "Ancient pressure suit", 2, True), ("fine_hacking_tools", "Fine hacking tools", 1, True)],
                  [("nanomachine_swarm", "Nanomachine swarm", 0, False), ("corrupted_data_orb", "Corrupted data-orb", 1, False), ("artificial_familiar", "Artificial familiar", 0, False)]],
        "abilities": [("the_churn", "The Churn"), ("bleeding_edge", "Bleeding Edge"), ("living_weapon", "Living Weapon"), ("patient_zero", "Patient Zero"),
                      ("agent_of_change", "Agent of Change"), ("vessel", "Vessel"), ("vector", "Vector")],
    },
]

# Craft (crew) types: abilities (names), core (name), xp focus, own upgrades, elites, modules (names), starting upgrades.
CRAFTS = [
    {
        "key": "cannibal", "name": "Cannibal Craft", "core": "The Gullet",
        "xp": {"en": "scrapping, salvage or sabotage", "it": "demolizione, recupero o sabotaggio"},
        "abilities": [("scavengers", "Scavengers"), ("all_hands", "All Hands"), ("magpies", "Magpies"), ("scrap_eaters", "Scrap Eaters"),
                      ("belly_of_the_beast", "Belly of the Beast"), ("plague_of_locusts", "Plague of Locusts")],
        "harness": ("salvage_harnesses", "Salvage Harnesses"), "elites": [("elite_aces", "Elite Aces"), ("elite_techs", "Elite Techs")],
        "modules": [("precision_cutters", "Precision Cutters"), ("refinery", "Refinery"), ("nanoswarm", "Nanoswarm"), ("maintenance_shafts", "Disused Maintenance Shafts"),
                    ("diagnostic_matrix", "Diagnostic Matrix"), ("afterburners", "Afterburners"), ("secure_relay", "Secure Relay"), ("surplus_hangar", "Surplus Hangar"),
                    ("hazardous_storage", "Hazardous Materials Storage"), ("ancient_archives", "Ancient Archives")],
        "start": {"systems": 1},
    },
    {
        "key": "dark_orb", "name": "Dark Orb", "core": "Cryo-Arithmetic Engines",
        "xp": {"en": "stealth, subversion or theft", "it": "furtività, sovversione o furto"},
        "abilities": [("creatures_of_the_night", "Creatures of the Night"), ("forget_me_now", "Forget-Me-Now"), ("synchronised", "Synchronised"), ("interlopers", "Interlopers"),
                      ("hunter_killer", "Hunter/Killer"), ("decoys", "Decoys")],
        "harness": ("stealth_harnesses", "Stealth Harnesses"), "elites": [("elite_agents", "Elite Agents"), ("elite_techs", "Elite Techs")],
        "modules": [("nanoswarm", "Nanoswarm"), ("cloning_vats", "Cloning Vats"), ("data_war_matrix", "Data-War Matrix"), ("lethe_field", "Lethe Field Generator"),
                    ("covert_entry_pods", "Covert Entry Pods"), ("empathy_scrubbers", "Empathy Scrubbers"), ("ancient_archives", "Ancient Archives"), ("baffler_array", "Baffler Array"),
                    ("counter_causal", "Counter Causal Computing"), ("torsion_drive", "Torsion Drive")],
        "start": {"security": 1, "savvy": 1},
    },
    {
        "key": "planet_splitter", "name": "Planet-Splitter", "core": "Planet-Splitter Battery",
        "xp": {"en": "battle, extortion or war", "it": "battaglia, estorsione o guerra"},
        "abilities": [("war_mongers", "War-Mongers"), ("brothers_in_arms", "Brothers in Arms"), ("sword_of_heaven", "Sword of Heaven"), ("tactical_superiority", "Tactical Superiority"),
                      ("nuclear_option", "Nuclear Option"), ("blood_money", "Blood Money")],
        "harness": ("military_harnesses", "Military Harnesses"), "elites": [("elite_aces", "Elite Aces"), ("elite_soldiers", "Elite Soldiers")],
        "modules": [("antimatter_payload", "Antimatter Payload"), ("nanoswarm", "Nanoswarm"), ("war_mind", "War-Mind"), ("empathy_scrubbers", "Empathy Scrubbers"),
                    ("cloning_vats", "Cloning Vats"), ("advanced_targeting", "Advanced Targeting"), ("refinery", "Refinery"), ("drive_regulator", "Drive Regulator"),
                    ("ancient_archives", "Ancient Archives"), ("military_hangar", "Military Hangar")],
        "start": {"guts": 1, "weapons": 1},
    },
    {
        "key": "god_machine", "name": "God-Machine", "core": "Deity Matrix",
        "xp": {"en": "converts, relics or territory for your god", "it": "convertiti, reliquie o territorio per il vostro dio"},
        "abilities": [("voices_of_god", "The Voices of God"), ("eyes_and_ears", "Eyes and Ears"), ("puppetmasters", "Puppetmasters"), ("behold_a_throne", "And Behold, a Throne"),
                      ("divine_programming", "Divine Programming"), ("bloodthirst", "Bloodthirst")],
        "harness": ("holy_raiment", "Holy Raiment"), "elites": [("elite_agents", "Elite Agents"), ("elite_soldiers", "Elite Soldiers")],
        "modules": [("nanoswarm", "Nanoswarm"), ("oracular_interface", "Oracular Interface"), ("cloning_vats", "Cloning Vats"), ("incarnation_throne", "Incarnation Throne"),
                    ("empathy_scrubbers", "Empathy Scrubbers"), ("ancient_archives", "Ancient Archives"), ("sacrificial_chambers", "Sacrificial Chambers"),
                    ("grand_reliquary", "Grand Reliquary"), ("holy_relay", "Holy Relay")],
        "start": {"savvy": 1},
    },
]

CRAFT_BACKGROUNDS = [("alien", "Alien"), ("ancient", "Ancient"), ("mothballed", "Mothballed"), ("retrofitted_wreck", "Retrofitted wreck"), ("revered", "Revered"),
                     ("reviled", "Reviled"), ("stolen", "Stolen")]
CRAFT_AI = [("alien", "Alien"), ("corpulent", "Corpulent"), ("creepy", "Creepy"), ("eager", "Eager"), ("friendly", "Friendly"), ("glitched", "Glitched"),
            ("listless", "Listless"), ("old", "Old"), ("proud", "Proud"), ("violent", "Violent")]
# Common upgrades: key, name, boxes
CRAFT_UPGRADES = [("armour", "Armour", 2), ("brig", "Brig", 1), ("security", "Security", 2), ("storage", "Storage", 2), ("weapons", "Weapons", 1), ("workshop", "Workshop", 1)]
CRAFT_TRAINING = [("guts", "Guts"), ("savvy", "Savvy"), ("systems", "Systems"), ("personal", "Personal")]
