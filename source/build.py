import json, pathlib
P = pathlib.Path("exemples")
L = [("led","Premier test : chenillard sur les LEDs (sans FreeRTOS)"),("ex32","3.2 Un premier code"),("ex33","3.3 Second code du polycopié (compte de 5 à 9)"),
     ("ex34","3.4 Compteur 3 digits"),("ex41","4.1 Compteur / décompteur (4 cas)"),("ex42","4.2 Tâche d'affichage"),("ex43","4.3 Interruption INT0"),
     ("ex51","5.1 Suspendre / réveiller (INT0, INT1)"),("ex61","6.1 et 6.2 Préemptif / coopératif"),("ex71","7.1 Timers"),("ex81","8.1 Time slicing"),("clavier","Clavier : affiche la touche appuyée")]
pres = [{"nom": n, "code": (P / f"{f}.c").read_text(encoding="utf-8")} for f, n in L]
page = pathlib.Path("page2.html").read_text(encoding="utf-8")
eng = pathlib.Path("engine.js").read_text(encoding="utf-8")
page = page.replace("/*ENGINE*/", eng.replace("</", "<\\/")).replace("/*PRESETS*/null", json.dumps(pres, ensure_ascii=False).replace("</", "<\\/"))
pathlib.Path("index.html").write_text(page, encoding="utf-8")
print(len(page))
