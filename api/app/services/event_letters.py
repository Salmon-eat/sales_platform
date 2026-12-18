"""Letters about something that happened to a person: a payment, an ad checked, a firm checked, an answer
to a vacancy, a reply from support, a plan about to end.

Each kind is built from its texts and from the data taken when it happened (the payload of the queued
letter), so building one needs nothing from the database: the worker, the admin preview and the tests
all build it the same way. Every kind has the same text fields (subject, title, intro, button, note),
so the team can later change any of them per language without touching code.
"""

import re
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from datetime import date
from typing import Any, Literal

from app.core.config import settings
from app.models.i18n import url_prefix
from app.services.letters import Button, Item, Letter, Unsubscribe, absolute
from app.services.notify import account_url, page_url

# the text fields every kind has; placeholders in braces come from the payload
FIELDS = ("subject", "title", "intro", "button", "note")

TEXTS: dict[str, dict[str, dict[str, str]]] = {
    "payment_ok": {
        "es": {
            "subject": "Pago recibido: {product}",
            "title": "Pago recibido",
            "intro": "¡Gracias! Hemos recibido tu pago y el servicio ya está activado.",
            "button": "Abrir mi cuenta",
        },
        "en": {
            "subject": "Payment received: {product}",
            "title": "Payment received",
            "intro": "Thank you! We have received your payment and the service is already on.",
            "button": "Open my account",
        },
        "pt": {
            "subject": "Pagamento recebido: {product}",
            "title": "Pagamento recebido",
            "intro": "Obrigado! Recebemos o seu pagamento e o serviço já está ativo.",
            "button": "Abrir a minha conta",
        },
        "fr": {
            "subject": "Paiement reçu : {product}",
            "title": "Paiement reçu",
            "intro": "Merci ! Nous avons reçu votre paiement et le service est déjà activé.",
            "button": "Ouvrir mon compte",
        },
        "de": {
            "subject": "Zahlung erhalten: {product}",
            "title": "Zahlung erhalten",
            "intro": "Vielen Dank! Wir haben Ihre Zahlung erhalten, der Dienst ist bereits aktiv.",
            "button": "Mein Konto öffnen",
        },
        "uk": {
            "subject": "Оплату отримано: {product}",
            "title": "Оплату отримано",
            "intro": "Дякуємо! Ми отримали оплату, послугу вже ввімкнено.",
            "button": "Відкрити кабінет",
        },
        "ru": {
            "subject": "Оплата получена: {product}",
            "title": "Оплата получена",
            "intro": "Спасибо! Мы получили оплату, услуга уже включена.",
            "button": "Открыть кабинет",
        },
    },
    "subscription_ending": {
        "es": {
            "subject": "Tu plan «{plan}» termina pronto",
            "title": "Tu plan termina pronto",
            "intro": "El plan «{plan}» es válido hasta el {date}. Para seguir, escríbenos o mira los planes.",
            "button": "Ver los planes",
        },
        "en": {
            "subject": "Your “{plan}” plan ends soon",
            "title": "Your plan ends soon",
            "intro": "The “{plan}” plan is valid until {date}. To keep it, write to us or see the plans.",
            "button": "See the plans",
        },
        "pt": {
            "subject": "O seu plano «{plan}» termina em breve",
            "title": "O seu plano termina em breve",
            "intro": "O plano «{plan}» é válido até {date}. Para continuar, escreva-nos ou veja os planos.",
            "button": "Ver os planos",
        },
        "fr": {
            "subject": "Votre formule « {plan} » se termine bientôt",
            "title": "Votre formule se termine bientôt",
            "intro": "La formule « {plan} » est valable jusqu'au {date}. Pour la garder, écrivez-nous "
            "ou consultez les formules.",
            "button": "Voir les formules",
        },
        "de": {
            "subject": "Ihr Tarif „{plan}“ endet bald",
            "title": "Ihr Tarif endet bald",
            "intro": "Der Tarif „{plan}“ gilt bis {date}. Um ihn zu behalten, schreiben Sie uns "
            "oder sehen Sie sich die Tarife an.",
            "button": "Tarife ansehen",
        },
        "uk": {
            "subject": "Ваш тариф «{plan}» скоро завершиться",
            "title": "Тариф скоро завершиться",
            "intro": "Тариф «{plan}» діє до {date}. Щоб продовжити його, напишіть нам або відкрийте "
            "сторінку тарифів.",
            "button": "Подивитися тарифи",
        },
        "ru": {
            "subject": "Ваш тариф «{plan}» скоро закончится",
            "title": "Тариф скоро закончится",
            "intro": "Тариф «{plan}» действует до {date}. Чтобы продлить его, напишите нам или откройте "
            "страницу тарифов.",
            "button": "Посмотреть тарифы",
        },
    },
    "ad_published": {
        "es": {
            "subject": "Anuncio publicado: {title}",
            "title": "Anuncio publicado",
            "intro": "Tu anuncio «{title}» ya está disponible en Citobazar.",
            "button": "Ver el anuncio",
            "note": "Publicado",
        },
        "en": {
            "subject": "Ad published: {title}",
            "title": "Ad published",
            "intro": "Your ad “{title}” is now live on Citobazar.",
            "button": "View the ad",
            "note": "Published",
        },
        "pt": {
            "subject": "Anúncio publicado: {title}",
            "title": "Anúncio publicado",
            "intro": "O seu anúncio «{title}» já está disponível no Citobazar.",
            "button": "Ver o anúncio",
            "note": "Publicado",
        },
        "fr": {
            "subject": "Annonce publiée : {title}",
            "title": "Annonce publiée",
            "intro": "Votre annonce « {title} » est maintenant en ligne sur Citobazar.",
            "button": "Voir l'annonce",
            "note": "Publiée",
        },
        "de": {
            "subject": "Anzeige veröffentlicht: {title}",
            "title": "Anzeige veröffentlicht",
            "intro": "Ihre Anzeige „{title}“ ist jetzt auf Citobazar online.",
            "button": "Anzeige ansehen",
            "note": "Veröffentlicht",
        },
        "uk": {
            "subject": "Оголошення опубліковано: {title}",
            "title": "Оголошення опубліковано",
            "intro": "Ваше оголошення «{title}» вже доступне на Citobazar.",
            "button": "Переглянути оголошення",
            "note": "Опубліковано",
        },
        "ru": {
            "subject": "Объявление опубликовано: {title}",
            "title": "Объявление опубликовано",
            "intro": "Ваше объявление «{title}» уже доступно на Citobazar.",
            "button": "Посмотреть объявление",
            "note": "Опубликовано",
        },
    },
    "ad_rejected": {
        "es": {
            "subject": "Hay que corregir tu anuncio: {title}",
            "title": "Hay que corregir el anuncio",
            "intro": "Hemos revisado «{title}» y todavía no podemos publicarlo. En tu cuenta verás el motivo "
            "y qué cambiar; después, envíalo de nuevo.",
            "button": "Abrir mis anuncios",
        },
        "en": {
            "subject": "Your ad needs a fix: {title}",
            "title": "The ad needs a fix",
            "intro": "We checked “{title}” and cannot publish it yet. Your account shows why and what to "
            "change; then send it again.",
            "button": "Open my ads",
        },
        "pt": {
            "subject": "É preciso corrigir o seu anúncio: {title}",
            "title": "É preciso corrigir o anúncio",
            "intro": "Verificámos «{title}» e ainda não o podemos publicar. Na sua conta verá o motivo e o "
            "que alterar; depois, envie-o novamente.",
            "button": "Abrir os meus anúncios",
        },
        "fr": {
            "subject": "Votre annonce est à corriger : {title}",
            "title": "L'annonce est à corriger",
            "intro": "Nous avons vérifié « {title} » et ne pouvons pas encore la publier. Votre compte "
            "indique pourquoi et quoi modifier ; renvoyez-la ensuite.",
            "button": "Ouvrir mes annonces",
        },
        "de": {
            "subject": "Ihre Anzeige muss korrigiert werden: {title}",
            "title": "Die Anzeige muss korrigiert werden",
            "intro": "Wir haben „{title}“ geprüft und können sie noch nicht veröffentlichen. In Ihrem Konto "
            "sehen Sie den Grund und was zu ändern ist; senden Sie sie danach erneut.",
            "button": "Meine Anzeigen öffnen",
        },
        "uk": {
            "subject": "Оголошення потрібно виправити: {title}",
            "title": "Оголошення потрібно виправити",
            "intro": "Ми перевірили «{title}» і поки не можемо його опублікувати. Причину й що змінити "
            "ви побачите в кабінеті; після виправлення надішліть його ще раз.",
            "button": "Відкрити мої оголошення",
        },
        "ru": {
            "subject": "Объявление нужно исправить: {title}",
            "title": "Объявление нужно исправить",
            "intro": "Мы проверили «{title}» и пока не можем его опубликовать. Причину и что изменить "
            "вы увидите в кабинете; после исправления отправьте его ещё раз.",
            "button": "Открыть мои объявления",
        },
    },
    "company_approved": {
        "es": {
            "subject": "Página de empresa publicada: {name}",
            "title": "Página de empresa publicada",
            "intro": "Hemos revisado la página de «{name}». Ya aparece en el directorio de empresas de "
            "Citobazar.",
            "button": "Ver la página",
        },
        "en": {
            "subject": "Company page published: {name}",
            "title": "Company page published",
            "intro": "We have checked the page of “{name}”. It now shows in the Citobazar company directory.",
            "button": "View the page",
        },
        "pt": {
            "subject": "Página da empresa publicada: {name}",
            "title": "Página da empresa publicada",
            "intro": "Verificámos a página de «{name}». Já aparece no diretório de empresas do Citobazar.",
            "button": "Ver a página",
        },
        "fr": {
            "subject": "Page d'entreprise publiée : {name}",
            "title": "Page d'entreprise publiée",
            "intro": "Nous avons vérifié la page de « {name} ». Elle figure désormais dans l'annuaire des "
            "entreprises de Citobazar.",
            "button": "Voir la page",
        },
        "de": {
            "subject": "Firmenseite veröffentlicht: {name}",
            "title": "Firmenseite veröffentlicht",
            "intro": "Wir haben die Seite von „{name}“ geprüft. Sie steht jetzt im Firmenverzeichnis von "
            "Citobazar.",
            "button": "Seite ansehen",
        },
        "uk": {
            "subject": "Сторінку компанії опубліковано: {name}",
            "title": "Сторінку компанії опубліковано",
            "intro": "Ми перевірили сторінку «{name}». Тепер вона є в каталозі компаній Citobazar.",
            "button": "Переглянути сторінку",
        },
        "ru": {
            "subject": "Страница компании опубликована: {name}",
            "title": "Страница компании опубликована",
            "intro": "Мы проверили страницу «{name}». Теперь она есть в каталоге компаний Citobazar.",
            "button": "Посмотреть страницу",
        },
    },
    "company_rejected": {
        "es": {
            "subject": "Hay que corregir la página de empresa: {name}",
            "title": "Hay que corregir la página de empresa",
            "intro": "Hemos revisado la página de «{name}» y todavía no podemos publicarla. "
            "En tu cuenta verás el motivo; después de corregirla, envíala de nuevo.",
            "button": "Abrir mi cuenta",
        },
        "en": {
            "subject": "Your company page needs a fix: {name}",
            "title": "The company page needs a fix",
            "intro": "We checked the page of “{name}” and cannot publish it yet. Your account shows why; "
            "after fixing it, send it again.",
            "button": "Open my account",
        },
        "pt": {
            "subject": "É preciso corrigir a página da empresa: {name}",
            "title": "É preciso corrigir a página da empresa",
            "intro": "Verificámos a página de «{name}» e ainda não a podemos publicar. Na sua conta verá o "
            "motivo; depois de corrigir, envie-a novamente.",
            "button": "Abrir a minha conta",
        },
        "fr": {
            "subject": "La page d'entreprise est à corriger : {name}",
            "title": "La page d'entreprise est à corriger",
            "intro": "Nous avons vérifié la page de « {name} » et ne pouvons pas encore la publier. Votre "
            "compte indique pourquoi ; après correction, renvoyez-la.",
            "button": "Ouvrir mon compte",
        },
        "de": {
            "subject": "Die Firmenseite muss korrigiert werden: {name}",
            "title": "Die Firmenseite muss korrigiert werden",
            "intro": "Wir haben die Seite von „{name}“ geprüft und können sie noch nicht veröffentlichen. "
            "Den Grund sehen Sie in Ihrem Konto; senden Sie sie nach der Korrektur erneut.",
            "button": "Mein Konto öffnen",
        },
        "uk": {
            "subject": "Сторінку компанії потрібно виправити: {name}",
            "title": "Сторінку компанії потрібно виправити",
            "intro": "Ми перевірили сторінку «{name}» і поки не можемо її опублікувати. Причину ви побачите "
            "в кабінеті; після виправлення надішліть її ще раз.",
            "button": "Відкрити кабінет",
        },
        "ru": {
            "subject": "Страницу компании нужно исправить: {name}",
            "title": "Страницу компании нужно исправить",
            "intro": "Мы проверили страницу «{name}» и пока не можем её опубликовать. Причину вы увидите "
            "в кабинете; после исправления отправьте её ещё раз.",
            "button": "Открыть кабинет",
        },
    },
    "company_verified": {
        "es": {
            "subject": "Empresa verificada: {name}",
            "title": "Empresa verificada",
            "intro": "Hemos comprobado los documentos de «{name}». Tus anuncios ya se muestran como de una "
            "empresa verificada.",
            "button": "Ver la página",
        },
        "en": {
            "subject": "Company verified: {name}",
            "title": "Company verified",
            "intro": "We have checked the documents of “{name}”. Your ads now show as those of a verified "
            "company.",
            "button": "View the page",
        },
        "pt": {
            "subject": "Empresa verificada: {name}",
            "title": "Empresa verificada",
            "intro": "Verificámos os documentos de «{name}». Os seus anúncios já aparecem como de uma "
            "empresa verificada.",
            "button": "Ver a página",
        },
        "fr": {
            "subject": "Entreprise vérifiée : {name}",
            "title": "Entreprise vérifiée",
            "intro": "Nous avons vérifié les documents de « {name} ». "
            "Vos annonces s'affichent désormais comme celles d'une entreprise vérifiée.",
            "button": "Voir la page",
        },
        "de": {
            "subject": "Firma verifiziert: {name}",
            "title": "Firma verifiziert",
            "intro": "Wir haben die Unterlagen von „{name}“ geprüft. Ihre Anzeigen erscheinen jetzt als die "
            "einer verifizierten Firma.",
            "button": "Seite ansehen",
        },
        "uk": {
            "subject": "Компанію перевірено: {name}",
            "title": "Компанію перевірено",
            "intro": "Ми перевірили документи «{name}». Тепер ваші оголошення показуються з позначкою "
            "перевіреної компанії.",
            "button": "Переглянути сторінку",
        },
        "ru": {
            "subject": "Компания проверена: {name}",
            "title": "Компания проверена",
            "intro": "Мы проверили документы «{name}». Теперь ваши объявления показываются с отметкой "
            "проверенной компании.",
            "button": "Посмотреть страницу",
        },
    },
    "job_response": {
        "es": {
            "subject": "Nueva respuesta a tu oferta: {title}",
            "title": "Nueva respuesta a tu oferta",
            "intro": "{name} ha respondido a tu oferta «{title}». El contacto y el CV están en tu cuenta.",
            "button": "Ver la respuesta",
        },
        "en": {
            "subject": "New answer to your vacancy: {title}",
            "title": "New answer to your vacancy",
            "intro": "{name} has answered your vacancy “{title}”. The contact details and CV are in your "
            "account.",
            "button": "See the answer",
        },
        "pt": {
            "subject": "Nova resposta à sua oferta: {title}",
            "title": "Nova resposta à sua oferta",
            "intro": "{name} respondeu à sua oferta «{title}». O contacto e o CV estão na sua conta.",
            "button": "Ver a resposta",
        },
        "fr": {
            "subject": "Nouvelle réponse à votre offre : {title}",
            "title": "Nouvelle réponse à votre offre",
            "intro": "{name} a répondu à votre offre « {title} ». Les coordonnées et le CV sont dans votre "
            "compte.",
            "button": "Voir la réponse",
        },
        "de": {
            "subject": "Neue Bewerbung auf Ihre Stelle: {title}",
            "title": "Neue Bewerbung auf Ihre Stelle",
            "intro": "{name} hat sich auf Ihre Stelle „{title}“ beworben. Kontakt und Lebenslauf finden Sie "
            "in Ihrem Konto.",
            "button": "Bewerbung ansehen",
        },
        "uk": {
            "subject": "Новий відгук на вакансію: {title}",
            "title": "Новий відгук на вакансію",
            "intro": "Новий відгук від {name} на вашу вакансію «{title}». Контакти й резюме кандидата — у "
            "кабінеті.",
            "button": "Подивитися відгук",
        },
        "ru": {
            "subject": "Новый отклик на вакансию: {title}",
            "title": "Новый отклик на вакансию",
            "intro": "Новый отклик от {name} на вашу вакансию «{title}». Контакты и резюме кандидата — в "
            "кабинете.",
            "button": "Посмотреть отклик",
        },
    },
    "support_reply": {
        "es": {
            "subject": "Respuesta del equipo de Citobazar (consulta n.º {number})",
            "title": "Respuesta del equipo",
            "intro": "Hemos respondido a tu consulta n.º {number}.",
            "button": "Abrir el chat",
            "note": "Si te queda alguna duda, responde a este correo.",
        },
        "en": {
            "subject": "Citobazar support reply (request No. {number})",
            "title": "Support reply",
            "intro": "We have answered your request No. {number}.",
            "button": "Open the chat",
            "note": "If you still have questions, just reply to this email.",
        },
        "pt": {
            "subject": "Resposta do apoio Citobazar (pedido n.º {number})",
            "title": "Resposta do apoio",
            "intro": "Respondemos ao seu pedido n.º {number}.",
            "button": "Abrir o chat",
            "note": "Se ainda tiver dúvidas, basta responder a este e-mail.",
        },
        "fr": {
            "subject": "Réponse de l'assistance Citobazar (demande n° {number})",
            "title": "Réponse de l'assistance",
            "intro": "Nous avons répondu à votre demande n° {number}.",
            "button": "Ouvrir la discussion",
            "note": "Si vous avez encore des questions, répondez simplement à cet e-mail.",
        },
        "de": {
            "subject": "Antwort des Citobazar-Supports (Anfrage Nr. {number})",
            "title": "Antwort des Supports",
            "intro": "Wir haben Ihre Anfrage Nr. {number} beantwortet.",
            "button": "Chat öffnen",
            "note": "Wenn noch Fragen offen sind, antworten Sie einfach auf diese E-Mail.",
        },
        "uk": {
            "subject": "Відповідь підтримки Citobazar (звернення №{number})",
            "title": "Відповідь підтримки",
            "intro": "Ми відповіли на ваше звернення №{number}.",
            "button": "Відкрити чат",
            "note": "Якщо питання залишилися, просто відповідайте на цей лист.",
        },
        "ru": {
            "subject": "Ответ поддержки Citobazar (обращение №{number})",
            "title": "Ответ поддержки",
            "intro": "Мы ответили на ваше обращение №{number}.",
            "button": "Открыть чат",
            "note": "Если остались вопросы, просто ответьте на это письмо.",
        },
    },
}

# words the letters need besides the fields: receipt lines and the support team's name
WORDS: dict[str, dict[str, str]] = {
    "es": {
        "product": "Servicio",
        "amount": "Importe",
        "order": "Pedido",
        "days": "Duración",
        "days_value": "{days} días",
        "team": "Equipo de Citobazar",
    },
    "en": {
        "product": "Service",
        "amount": "Amount",
        "order": "Order",
        "days": "Duration",
        "days_value": "{days} days",
        "team": "Citobazar team",
    },
    "pt": {
        "product": "Serviço",
        "amount": "Valor",
        "order": "Pedido",
        "days": "Duração",
        "days_value": "{days} dias",
        "team": "Equipa Citobazar",
    },
    "fr": {
        "product": "Service",
        "amount": "Montant",
        "order": "Commande",
        "days": "Durée",
        "days_value": "{days} jours",
        "team": "Équipe Citobazar",
    },
    "de": {
        "product": "Leistung",
        "amount": "Betrag",
        "order": "Bestellung",
        "days": "Dauer",
        "days_value": "{days} Tage",
        "team": "Citobazar-Team",
    },
    "uk": {
        "product": "Послуга",
        "amount": "Сума",
        "order": "Замовлення",
        "days": "Термін",
        "days_value": "{days} дн.",
        "team": "Команда підтримки Citobazar",
    },
    "ru": {
        "product": "Услуга",
        "amount": "Сумма",
        "order": "Заказ",
        "days": "Срок",
        "days_value": "{days} дн.",
        "team": "Команда поддержки Citobazar",
    },
}

# the date as people write it in each language
DATE = {
    "es": "%d/%m/%Y",
    "en": "%d %b %Y",
    "pt": "%d/%m/%Y",
    "fr": "%d/%m/%Y",
    "de": "%d.%m.%Y",
    "uk": "%d.%m.%Y",
    "ru": "%d.%m.%Y",
}

TARIFFS_SLUG = {
    "es": "tarifas",
    "en": "pricing",
    "pt": "precos",
    "fr": "tarifs",
    "de": "preise",
    "uk": "taryfy",
    "ru": "tarify",
}
COMPANIES_SLUG = {
    "es": "empresas",
    "en": "companies",
    "pt": "empresas",
    "fr": "entreprises",
    "de": "firmen",
    "uk": "firmy",
    "ru": "firmy",
}


class _Blank(dict):
    """A placeholder the payload lacks becomes empty text, never an error in the worker."""

    def __missing__(self, key: str) -> str:
        return ""


def texts(kind: str, lang: str, overrides: Mapping[str, str] | None = None) -> dict[str, str]:
    """The kind's words in this language: the team's own wording where it has one, else ours."""
    base = TEXTS[kind].get(lang) or TEXTS[kind]["es"]
    return {field: (overrides or {}).get(field) or base.get(field, "") for field in FIELDS}


def fill(template: str, values: Mapping[str, Any]) -> str:
    return template.format_map(_Blank(values)) if template else ""


def money(cents: int, lang: str, currency: str = "EUR") -> str:
    """4,99 € in most languages, 4.99 € in English: the way a price reads on the site."""
    whole, part = divmod(cents, 100)
    sep = "." if lang == "en" else ","
    sign = "€" if currency == "EUR" else currency
    return f"{whole}{sep}{part:02d} {sign}"


def _name(names: Mapping[str, str] | str | None, lang: str) -> str:
    """A name stored per language (a product, a plan), or plain text."""
    if isinstance(names, Mapping):
        return names.get(lang) or names.get("es") or next(iter(names.values()), "")
    return names or ""


def _site() -> str:
    return settings.public_site_url.rstrip("/")


# who may get a kind of letter, besides having an active account with an address:
# always: whatever the switches say (a receipt, a check of their ad, a reply from support);
# notices: unless they switched "email me" off (news about their vacancy, a plan ending);
# newsletter: only while they said yes to news and offers (models.user.User.marketing)
Consent = Literal["always", "notices", "newsletter"]


@dataclass(frozen=True)
class Kind:
    """One kind of queued letter: how it is built, who may get it and which address it comes from."""

    build: Callable[[str, Mapping[str, Any], Mapping[str, str] | None], Letter]
    consent: Consent
    sender: str = "noreply"


def _letter(
    kind: str,
    lang: str,
    values: Mapping[str, Any],
    words: dict[str, str],
    url: str,
    *,
    notes: tuple[str, ...] | None = None,
    **extra: Any,
) -> Letter:
    """The parts every event letter shares; `notes` replaces the default small print (the note field)."""
    note = fill(words["note"], values)
    return Letter(
        kind=kind,
        sender=KINDS[kind].sender,
        lang=lang,
        subject=fill(words["subject"], values),
        title=fill(words["title"], values),
        paragraphs=(fill(words["intro"], values),),
        button=Button(fill(words["button"], values), url),
        notes=notes if notes is not None else ((note,) if note else ()),
        **extra,
    )


def payment_ok(lang: str, data: Mapping[str, Any], overrides: Mapping[str, str] | None = None) -> Letter:
    words, w = texts("payment_ok", lang, overrides), WORDS[lang]
    product = _name(data.get("product"), lang)
    facts = [
        (w["product"], product),
        (w["amount"], money(int(data.get("amount", 0)), lang, data.get("currency", "EUR"))),
    ]
    if data.get("days"):
        facts.append((w["days"], w["days_value"].format(days=data["days"])))
    facts.append((w["order"], f"№{data.get('order', '')}"))
    return _letter(
        "payment_ok", lang, {"product": product}, words, account_url(lang, "ads"), facts=tuple(facts)
    )


def subscription_ending(
    lang: str, data: Mapping[str, Any], overrides: Mapping[str, str] | None = None
) -> Letter:
    words = texts("subscription_ending", lang, overrides)
    ends = date.fromisoformat(data["ends_on"]).strftime(DATE[lang]) if data.get("ends_on") else ""
    values = {"plan": _name(data.get("plan"), lang), "date": ends}
    return _letter("subscription_ending", lang, values, words, page_url(TARIFFS_SLUG, lang))


def ad_published(lang: str, data: Mapping[str, Any], overrides: Mapping[str, str] | None = None) -> Letter:
    words = texts("ad_published", lang, overrides)
    title = data.get("title", "")
    url = absolute(data.get("url")) or account_url(lang, "ads")
    note = fill(words["note"], {"title": title})
    item = Item(title=title, meta=f"✓ {note}" if note else "", url=url, photo=data.get("photo"))
    # here the note is the ad's status on its card, not small print under the button
    return _letter("ad_published", lang, {"title": title}, words, url, notes=(), items=(item,))


def ad_rejected(lang: str, data: Mapping[str, Any], overrides: Mapping[str, str] | None = None) -> Letter:
    words = texts("ad_rejected", lang, overrides)
    return _letter("ad_rejected", lang, {"title": data.get("title", "")}, words, account_url(lang, "ads"))


def _company_url(lang: str, data: Mapping[str, Any]) -> str:
    slug = data.get("slug")
    return f"{page_url(COMPANIES_SLUG, lang)}/{slug}" if slug else account_url(lang, "profile")


def company_approved(
    lang: str, data: Mapping[str, Any], overrides: Mapping[str, str] | None = None
) -> Letter:
    words = texts("company_approved", lang, overrides)
    return _letter("company_approved", lang, {"name": data.get("name", "")}, words, _company_url(lang, data))


def company_rejected(
    lang: str, data: Mapping[str, Any], overrides: Mapping[str, str] | None = None
) -> Letter:
    words = texts("company_rejected", lang, overrides)
    return _letter(
        "company_rejected", lang, {"name": data.get("name", "")}, words, account_url(lang, "profile")
    )


def company_verified(
    lang: str, data: Mapping[str, Any], overrides: Mapping[str, str] | None = None
) -> Letter:
    words = texts("company_verified", lang, overrides)
    return _letter("company_verified", lang, {"name": data.get("name", "")}, words, _company_url(lang, data))


def job_response(lang: str, data: Mapping[str, Any], overrides: Mapping[str, str] | None = None) -> Letter:
    words = texts("job_response", lang, overrides)
    values = {"title": data.get("title", ""), "name": data.get("name", "")}
    return _letter("job_response", lang, values, words, account_url(lang, "ads"))


def support_url(lang: str, token: str | None) -> str:
    """The site with the support chat opened on this very conversation, in any browser."""
    base = f"{_site()}/{url_prefix(lang)}"
    return f"{base}?support={token}" if token else base


def support_reply(lang: str, data: Mapping[str, Any], overrides: Mapping[str, str] | None = None) -> Letter:
    words = texts("support_reply", lang, overrides)
    reply = Item(title=WORDS[lang]["team"], meta=data.get("text", ""))
    url = support_url(lang, data.get("token"))
    return _letter("support_reply", lang, {"number": data.get("number", "")}, words, url, items=(reply,))


def campaign(lang: str, data: Mapping[str, Any], overrides: Mapping[str, str] | None = None) -> Letter:
    """A newsletter letter (models.campaign): the team's own text, frozen in the payload when the
    campaign was sent, with the reader's own way out. It has no editable default texts."""
    del overrides
    label, url = data.get("button_label"), data.get("button_url")
    leave_page, one_click = data.get("leave_page"), data.get("leave_one_click")
    return Letter(
        kind="campaign",
        sender=KINDS["campaign"].sender,
        lang=lang,
        subject=data.get("subject", ""),
        title=data.get("title", ""),
        paragraphs=paragraphs(data.get("body", "")),
        button=Button(label, absolute(url) or url) if label and url else None,
        unsubscribe=Unsubscribe(leave_page, one_click) if leave_page and one_click else None,
    )


def paragraphs(body: str) -> tuple[str, ...]:
    """Plain text as the team typed it: an empty line starts a new paragraph."""
    return tuple(part.strip() for part in re.split(r"\n\s*\n", body) if part.strip())


KINDS: dict[str, Kind] = {
    "payment_ok": Kind(payment_ok, consent="always"),
    "subscription_ending": Kind(subscription_ending, consent="always"),
    "ad_published": Kind(ad_published, consent="always"),
    "ad_rejected": Kind(ad_rejected, consent="always"),
    "company_approved": Kind(company_approved, consent="always", sender="support"),
    "company_rejected": Kind(company_rejected, consent="always", sender="support"),
    "company_verified": Kind(company_verified, consent="always", sender="support"),
    "job_response": Kind(job_response, consent="notices"),
    "support_reply": Kind(support_reply, consent="always", sender="support"),
    "campaign": Kind(campaign, consent="newsletter", sender="info"),
}

# the kinds whose words the team can change per language (models.email.LetterText)
EDITABLE = tuple(TEXTS)
