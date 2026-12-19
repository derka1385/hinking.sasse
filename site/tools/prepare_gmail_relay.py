#!/usr/bin/env python3
"""Prepare private Apps Script files, or activate a confirmed web-app deployment."""
import argparse
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[2]

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--email', help='Committee inbox; otherwise use the existing private configuration.')
    parser.add_argument('--output', type=Path, default=Path.home()/'Document/ChatGPT/hiking sasse/Gmail formulaire')
    parser.add_argument('--deployment-url', help='Confirmed Apps Script public /exec URL; activates the browser transport.')
    args = parser.parse_args()
    recipient = args.email
    if not recipient:
        path = Path.home()/'Document/HikingClubData/settings.json'
        recipient = json.loads(path.read_text()).get('notification_email') if path.exists() else ''
    if not isinstance(recipient, str) or not re.fullmatch(r'[^\s<>@,;:]+@[^\s<>@,;:]+\.[^\s<>@,;:]+', recipient):
        parser.error('Supply the committee email with --email.')
    roles = json.loads((ROOT/'site/data/committee-roles.json').read_text())['roles']
    source = (ROOT/'site/integrations/google-apps-script/Code.gs.template').read_text()
    source = source.replace("'__COMMITTEE_EMAIL__'", json.dumps(recipient))
    source = source.replace('__ROLE_MAP__', json.dumps({r['id']:r['name'] for r in roles}, ensure_ascii=False))
    assert '__ROLE_MAP__' not in source
    args.output.mkdir(parents=True, exist_ok=True)
    (args.output/'Code.gs').write_text(source)
    (args.output/'appsscript.json').write_bytes((ROOT/'site/integrations/google-apps-script/appsscript.json').read_bytes())
    activation_status = ('Le déploiement Google a été raccordé dans la configuration du formulaire. Vérifier la réception d’un email technique après publication.' if args.deployment_url else 'Le code est prêt, mais n’a pas encore été activé dans Google. Le site en ligne conserve son ancien service tant qu’aucune URL /exec n’a été raccordée.')
    (args.output/'Activation Gmail.md').write_text(f'''# Activation Gmail — Hiking SASSE

Adresse destinataire : {recipient}

{activation_status}

1. Ouvrir https://script.google.com/ et créer un projet « Hiking SASSE — Candidatures » dans le compte Google qui enverra les notifications.
2. Remplacer le contenu de Code.gs par le fichier Code.gs de ce dossier. Le catalogue contient les {len(roles)} postes actuels, sans Head of Hiking & Mountaineering.
3. Sélectionner la fonction configure et l’exécuter. Autoriser Google à envoyer les emails. Aucun mot de passe Gmail ne doit être copié dans le code ou le chat.
4. Choisir Déployer → Nouveau déploiement → Application web. Exécuter en tant que propriétaire du projet ; autoriser l’accès à tous, y compris les personnes non connectées. Ne pas partager le projet ou le compte Google.
5. Copier l’URL du déploiement qui se termine par /exec et la transmettre à Codex. L’ouverture de cette URL doit afficher configured: true et roleCount: {len(roles)}.

Codex pourra alors raccorder cette URL, publier les fichiers du formulaire et vérifier une candidature technique avant de confirmer l’activation. Les emails sont envoyés à l’adresse fixée côté serveur ; les visiteurs ne peuvent pas choisir leur destinataire. Reply-To contient l’adresse du candidat.

Le formulaire envoie une confirmation au navigateur seulement après acceptation de l’email par le service Google. Les quotas Google restent applicables. Les candidatures sont consultables dans Gmail ; elles ne sont pas synchronisées vers l’ancien espace comité Python.
''')
    if args.deployment_url:
        if not re.fullmatch(r'https://script\.google\.com/macros/s/[A-Za-z0-9_-]+/exec', args.deployment_url):
            parser.error('Use the public Google Apps Script URL ending in /exec.')
        config = {'type':'google-apps-script','url':args.deployment_url}
        (ROOT/'site/data/committee-delivery.json').write_text(json.dumps(config, indent=2)+'\n')
        print('Browser transport configured for the supplied deployment. Verify Google activation before publishing.')
    print('Private Google setup files:', args.output.resolve())

if __name__ == '__main__':
    main()
