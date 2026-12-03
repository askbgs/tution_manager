import { cookies } from 'next/headers';
const ta: Record<string, string> = {
  Dashboard: 'முகப்பு', Students: 'மாணவர்கள்', Classes: 'வகுப்புகள்', Attendance: 'வருகை', Fees: 'கட்டணங்கள்', Reminders: 'நினைவூட்டல்கள்', Reports: 'அறிக்கைகள்', Settings: 'அமைப்புகள்',
  'Sign in': 'உள்நுழைக', 'Sign out': 'வெளியேறு', 'Create account': 'கணக்கை உருவாக்கு', Email: 'மின்னஞ்சல்', Password: 'கடவுச்சொல்', 'Your name': 'உங்கள் பெயர்', 'Institute name': 'நிறுவனத்தின் பெயர்', District: 'மாவட்டம்',
  Name: 'பெயர்', 'Parent name': 'பெற்றோர் பெயர்', 'Parent phone': 'பெற்றோர் தொலைபேசி', 'Parent email': 'பெற்றோர் மின்னஞ்சல்', 'Send by': 'அனுப்பும் முறை', 'Message language': 'செய்தி மொழி',
  'Parent agreed to receive messages': 'செய்திகளைப் பெற பெற்றோர் ஒப்புக்கொண்டார்', Active: 'செயலில்', Save: 'சேமி', 'Add student': 'மாணவரைச் சேர்', 'Import CSV': 'CSV இறக்குமதி', Search: 'தேடு',
  'Add class': 'வகுப்பைச் சேர்', Subject: 'பாடம்', Schedule: 'நேர அட்டவணை', 'Monthly fee (LKR)': 'மாதக் கட்டணம் (LKR)', Enrol: 'பதிவு செய்', Remove: 'நீக்கு', 'Special fee (blank = class fee, 0 = free)': 'சிறப்புக் கட்டணம் (வெற்று = வகுப்புக் கட்டணம், 0 = இலவசம்)',
  Class: 'வகுப்பு', Date: 'திகதி', Show: 'காட்டு', Present: 'வந்தார்', 'Save attendance': 'வருகையைச் சேமி', Month: 'மாதம்', 'Create monthly fees': 'மாதக் கட்டணங்களை உருவாக்கு',
  Student: 'மாணவர்', Due: 'செலுத்த வேண்டிய திகதி', Amount: 'தொகை', Paid: 'செலுத்தியது', Balance: 'நிலுவை', Pay: 'செலுத்து', Method: 'முறை', Receipt: 'ரசீது', Print: 'அச்சிடு', Void: 'ரத்து செய்',
  'Queue due reminders now': 'நினைவூட்டல்களை வரிசைப்படுத்து', Status: 'நிலை', Message: 'செய்தி', Retry: 'மீண்டும் அனுப்பு', 'Collected this month': 'இம்மாதம் வசூலானது', 'Total arrears': 'மொத்த நிலுவை', 'Active students': 'செயலில் உள்ள மாணவர்கள்',
  Arrears: 'நிலுவைகள்', Collections: 'வசூல்கள்', 'Add staff': 'பணியாளரைச் சேர்', 'Fee due day of month': 'கட்டணம் செலுத்த வேண்டிய நாள்', 'Remind days before due': 'எத்தனை நாட்களுக்கு முன் நினைவூட்ட', Inactive: 'செயலற்ற', 'Mark attendance': 'வருகையைப் பதிவு செய்', 'Record payments': 'கட்டணங்களைப் பதிவு செய்', 'Quick actions': 'விரைவுச் செயல்கள்', 'Welcome back': 'மீண்டும் வருக', Overview: 'கண்ணோட்டம்', Classroom: 'வகுப்பறை', Money: 'பணம்', Admin: 'நிர்வாகம்', More: 'மேலும்', Owner: 'உரிமையாளர்', Staff: 'பணியாளர்',
  'Sign in to manage your classes': 'உங்கள் வகுப்புகளை நிர்வகிக்க உள்நுழைக', 'Set up your tuition class in a minute': 'உங்கள் வகுப்பை ஒரு நிமிடத்தில் அமைக்கவும்',
  'New here?': 'புதியவரா?', 'Already have an account?': 'ஏற்கனவே கணக்கு உள்ளதா?',
  'Mark attendance in seconds': 'நொடிகளில் வருகையைப் பதிவு செய்யுங்கள்', 'Tick students present on your phone. Parents of absent students get an alert.': 'உங்கள் தொலைபேசியில் வருகையைக் குறியுங்கள். வராத மாணவர்களின் பெற்றோருக்கு அறிவிப்பு செல்லும்.',
  'Collect fees, print receipts': 'கட்டணம் வசூலித்து ரசீது அச்சிடுங்கள்', 'Monthly fees are created for you. Part payments and arrears are tracked to the cent.': 'மாதக் கட்டணங்கள் தானாக உருவாகும். பகுதிக் கொடுப்பனவுகளும் நிலுவைகளும் சதம் வரை கணக்கிடப்படும்.',
  'Remind parents automatically': 'பெற்றோருக்குத் தானாக நினைவூட்டுங்கள்', 'WhatsApp, SMS or email reminders go out before and after the due date.': 'செலுத்த வேண்டிய திகதிக்கு முன்னும் பின்னும் WhatsApp, SMS அல்லது மின்னஞ்சல் நினைவூட்டல்கள் செல்லும்.',
  Parent: 'பெற்றோர்', Messages: 'செய்திகள்', 'Required before any reminder is sent': 'நினைவூட்டல் அனுப்ப இது அவசியம்', 'Inactive students get no new fees or messages': 'செயலற்ற மாணவர்களுக்கு புதிய கட்டணமோ செய்தியோ இல்லை',
  'Save changes': 'மாற்றங்களைச் சேமி', active: 'செயலில்', total: 'மொத்தம்', 'Fees overdue': 'கட்டணம் நிலுவை', All: 'அனைத்தும்', 'Search by name, parent or phone': 'பெயர், பெற்றோர் அல்லது தொலைபேசி மூலம் தேடுக',
  Contact: 'தொடர்பு', Overdue: 'நிலுவை', 'No class': 'வகுப்பு இல்லை', 'No consent': 'ஒப்புதல் இல்லை', Clear: 'நிலுவை இல்லை', 'No students match your search': 'தேடலுக்குப் பொருந்தும் மாணவர் இல்லை', 'No students yet': 'இன்னும் மாணவர்கள் இல்லை',
  'Add students one by one or import a CSV file.': 'மாணவர்களை ஒவ்வொருவராகச் சேர்க்கவும் அல்லது CSV கோப்பை இறக்குமதி செய்யவும்.', 'Enrol them in a class from the class page.': 'வகுப்புப் பக்கத்திலிருந்து வகுப்பில் பதிவு செய்யுங்கள்.',
  'Bring in a whole class list at once.': 'முழு வகுப்புப் பட்டியலையும் ஒரே தடவையில் சேர்க்கவும்.', Columns: 'நிரல்கள்', 'Download sample': 'மாதிரியைப் பதிவிறக்கு', Call: 'அழை', 'No parent details': 'பெற்றோர் விவரம் இல்லை',
  Allowed: 'அனுமதி உண்டு', 'Fee history': 'கட்டண வரலாறு', due: 'நிலுவை', 'Last 30 marked': 'கடைசி 30 பதிவுகள்', Absent: 'வரவில்லை', 'Edit details': 'விவரங்களைத் திருத்து',
  'Nothing here yet.': 'இன்னும் எதுவும் இல்லை.',
};
export async function getT() {
  const lang = (await cookies()).get('lang')?.value === 'ta' ? 'ta' : 'en';
  return { lang, t: (s: string) => (lang === 'ta' ? ta[s] ?? s : s) };
}
