export interface SocialLink {
  label: string;
  href: string;
  icon: 'github' | 'works' | 'mail' | 'zhihu' | 'x' | 'csdn';
  external?: boolean;
}

export interface NavItem {
  label: string;
  href: string;
}

export interface GiscusConfig {
  enabled: boolean;
  repo: string;
  repoId: string;
  category: string;
  categoryId: string;
  mapping: 'pathname' | 'url' | 'title' | 'og:title';
  lang: string;
}

export interface SiteConfig {
  siteTitle: string;
  siteSubtitle: string;
  heroPoeticLine: string;
  description: string;
  sealText: string;
  author: {
    name: string;
    role: string;
    affiliation: string;
    location: string;
    bio: string;
    interests: string[];
    email: string;
  };
  nav: NavItem[];
  socials: SocialLink[];
  footerNote: string;
  copyrightName: string;
  giscus: GiscusConfig;
}

/**
 * 个人网站集中配置文件
 * 修改这里的站名、竖排题词、作者信息、研究兴趣、社交链接与 Giscus 参数，即可全站同步更新。
 */
export const siteConfig: SiteConfig = {
  siteTitle: '鹤卿星野',
  siteSubtitle: 'iOS 底层 · 算法 · 笔记',
  heroPoeticLine: '浮光掠雪 · 仰观星河',
  description:
    '鹤卿的个人技术博客，记录 iOS 底层原理（GCD、RunLoop、内存管理）、Objective-C 开发与数据结构算法的学习笔记。',
  sealText: '鹤卿',
  author: {
    name: '鹤卿',
    role: 'iOS 开发者 · 技术探索与记录',
    affiliation: 'iOS 底层原理与数据结构算法',
    location: '代码与笔记之间',
    bio: '专注 iOS 开发与计算机基础学习，持续记录 GCD 并发编程、RunLoop 运行机制、内存管理底层原理以及数据结构与算法的思考与实践。',
    interests: ['iOS 底层原理', 'Objective-C / 多线程', 'RunLoop 与内存管理', '数据结构与算法'],
    email: '',
  },
  nav: [
    { label: '首页', href: '/' },
    { label: '博客', href: '/blog' },
    { label: '项目', href: '/projects' },
    { label: '碎碎念', href: '/moments' },
    { label: '近况', href: '/now' },
  ],
  socials: [
    {
      label: 'GitHub',
      href: 'https://github.com/luzi-zh',
      icon: 'github',
      external: true,
    },
    {
      label: 'CSDN 博客',
      href: 'https://blog.csdn.net/2502_93780134?type=blog',
      icon: 'csdn',
      external: true,
    },
    {
      label: '全部文章',
      href: '/blog',
      icon: 'works',
      external: false,
    },
  ],
  footerNote: '行远自迩，登高自卑；以笔记沉淀每一次深入底层的思考。',
  copyrightName: '鹤卿',
  giscus: {
    // 启用评论系统：在 https://giscus.app 获取仓库配置后填入下方字段，并将 enabled 设为 true
    enabled: false,
    repo: '',
    repoId: '',
    category: 'Announcements',
    categoryId: '',
    mapping: 'pathname',
    lang: 'zh-CN',
  },
};
