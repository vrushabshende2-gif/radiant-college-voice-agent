export default function Header({ onTalk }) {
  return <header className="site-header"><a className="brand" href="#home" aria-label="St. Vincent Pallotti College of Engg & Tech. home"><span className="crest"><i/><i/><i/></span><span>St. Vincent Pallotti<br/><b>College of Engg & Tech.</b></span></a><nav aria-label="Primary navigation"><a href="#home">Home</a><a href="#programs">Programs</a><a href="#admissions">Admissions</a><a href="#campus">Campus Life</a><a href="#contact">Contact</a></nav><button className="header-cta" onClick={onTalk}>Talk to Admissions <span>↗</span></button></header>;
}
