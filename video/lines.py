"""The demo's script: one line per scene, read aloud and shown as the
caption. Numbers are written the way they are said."""

VOICE = 'en-IN-NeerjaNeural'
RATE = '+10%'

# key: (spoken text, caption html)
LINES = {
    'start': (
        'Milaan is an AI GST firm for small Indian businesses. '
        'A business signs up with its GSTIN, or opens the demo shop.',
        'Milaan, the AI GST firm. Sign up with a <b>GSTIN</b>, or open the demo shop.',
    ),
    'month': (
        'Every purchase bill is checked against GSTR-2B, the government\'s '
        'record. Twenty two point eight lakh rupees is safe to claim. '
        'Four point four lakh is at risk.',
        'Every bill checked against GSTR-2B. <b>₹22.8 lakh</b> safe to claim, '
        '<b>₹4.4 lakh</b> at risk.',
    ),
    'note': (
        'Each morning, the owner gets one short note, in English and Hindi.',
        'A morning note for the owner, in <b>English and Hindi</b>.',
    ),
    'fix': (
        'Milaan drafts every correction to the books. The owner sees the old '
        'and new value, and says yes.',
        'Milaan drafts the fixes. The owner sees old and new, and <b>says yes</b>.',
    ),
    'chase': (
        'Suppliers who have not filed get a message in English and Hindi. '
        'One click approves them all.',
        'Suppliers who have not filed are <b>chased in English and Hindi</b>.',
    ),
    'reply': (
        'When a supplier writes back, Gemini reads the reply. '
        'A promise to file pauses the reminders.',
        '<b>Gemini reads each reply.</b> A promise pauses the reminders.',
    ),
    'return': (
        'Then Milaan drafts GSTR-3B, with reverse charge, rule thirty seven, '
        'and the time limit applied.',
        'The <b>GSTR-3B</b> draft: reverse charge, rule 37 and the time limit applied.',
    ),
    'overclaim': (
        'Filing straight from the books would have over-claimed this much '
        'credit. That is a tax notice, avoided.',
        'Filing from the books would over-claim <b>{amount}</b>. Notice avoided.',
    ),
    'sales': (
        'Sales become a GSTR-1 file, ready to upload.',
        'Sales become <b>GSTR-1</b>, ready to upload.',
    ),
    'evidence': (
        'Tested on seventeen thousand bills with known answers, it is '
        'ninety nine point six percent accurate on messy data. '
        'And Gemini, on twenty four test bills, booked none wrong.',
        '17,120 bills: <b>99.6%</b> accurate on messy data. '
        'Gemini on 24 test bills: <b>none booked wrong</b>.',
    ),
    'close': (
        'Milaan does the month\'s GST work. The owner only approves.',
        'Milaan does the month’s GST work. <b>The owner only approves.</b>',
    ),
}
