export type MuseumExhibit = {
  id: string; title: string; subtitle: string; year: string; category: string;
  description: string; impact: string[]; documents: { label: string; url: string }[];
  position: [number, number, number]; color: string;
};
// Demo content only. Replace with verified, approved achievements and source documents.
export const exhibits: MuseumExhibit[] = [
 {id:'founding',title:'محطات التأسيس',subtitle:'البدايات والرؤية المؤسسية',year:'2021',category:'التأسيس',description:'مساحة توثيقية لمراحل التأسيس والرؤية والأهداف المعلنة. تُستكمل التفاصيل من الوثائق الرسمية المعتمدة.',impact:['توثيق التسلسل الزمني للتأسيس','حفظ الوثائق والبيانات الرسمية'],documents:[],position:[-4,1.7,-5],color:'#C6A66B'},
 {id:'initiatives',title:'المبادرات والمشاريع',subtitle:'المبادرات المجتمعية والتنموية',year:'—',category:'المشاريع',description:'عرض المبادرات والمشاريع مع نطاق كل مبادرة ومراحل تنفيذها والنتائج المثبتة.',impact:['عرض أهداف المبادرات','توثيق مراحل التنفيذ والنتائج'],documents:[],position:[0,1.7,-7],color:'#4C9A78'},
 {id:'documents',title:'الأرشيف والوثائق',subtitle:'تقارير ووثائق منشورة',year:'—',category:'الوثائق',description:'أرشيف رقمي للوثائق القابلة للنشر، مع تاريخ الإصدار والجهة المصدرة ونسخة قابلة للقراءة.',impact:['تسهيل الوصول إلى الوثائق','ربط كل وثيقة بموضوعها وسياقها'],documents:[],position:[4,1.7,-5],color:'#6C8EAF'}
];
