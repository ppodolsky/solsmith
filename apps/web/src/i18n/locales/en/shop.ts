/** Shop: catalog, product pages and the request form. */
export const shop = {
  title: 'Shop',
  intro: 'Parts for shipping containers on site.',
  back: 'All products',
  link: 'In our shop',
  price: '{{value}} ₽',
  perSet: 'per set',
  specs: 'Specifications',
  uses: 'What you can mount',
  availability: { preorder: 'Pre-order', available: 'Available' },
  products: {
    dc20: {
      name: 'No-weld mount for shipping containers, M12',
      summary: 'Clamps into the corner fitting with one screw. No drilling or welding.',
      description:
        'A steel mount that goes into the side hole of the container’s corner fitting and tightens with one screw. No drilling or welding, and you can take it off and move it.',
      notice:
        'This is a prototype: we are collecting requests for the first batch and nothing is in stock. The pictures are 3D models and dimensions may change slightly. The safe load will be published after testing, and we won’t sell the mount before that. Not for lifting containers or fixing roofs.',
      caution: 'Load not tested yet; not for fixing roofs.',
      images: {
        main: 'Mount on a container’s corner fitting',
        example: 'Example: floodlight on a pole',
        parts: 'Parts of the mount',
        dimensions: 'Outer plate dimensions',
      },
      uses: {
        light: 'Floodlight or lamp',
        camera: 'Security camera',
        sign: 'Sign or nameplate',
        post: 'Small post or bracket',
      },
      specs: {
        plate: { label: 'Outer plate', value: '131 × 87 mm, 20 mm thick' },
        holes: { label: 'Mounting holes', value: '4 × M12 × 1.75, centres 100 × 50 mm apart' },
        material: { label: 'Material', value: 'Steel, zinc plated' },
        screw: { label: 'Centre screw', value: 'M16, 10 mm hex key' },
        fits: { label: 'Fits', value: 'Containers with ISO 1161 corner fittings' },
        includes: {
          label: 'In the set',
          value: 'Outer plate, clamping plate and screw. Lamp, pole, adapter plates and M12 bolts are not included.',
        },
      },
    },
  },
  request: {
    title: 'Send a request',
    intro: {
      preorder: 'No prepayment. We’ll write to you once testing is done and the first batch is ready to order.',
      available: 'We’ll reply with delivery options.',
    },
    use: 'What will you mount, and how heavy is it?',
    usePlaceholder: 'Floodlight, about 5 kg',
    quantity: 'Sets',
    container: 'Container',
    sizes: { '20': '20 ft', '40': '40 ft', other: 'Other' },
    total: 'Estimated total',
    telegram: 'Telegram',
    email: 'Email',
    copy: 'Copy text',
    copied: 'Copied',
    privacy: 'This opens your own app with the message written for you. The site doesn’t store your details.',
    closed: 'Requests aren’t open yet. Please check back soon.',
    subject: 'Request: {{name}}',
    message:
      'Hello! I’d like to request: {{name}}\nMounting: {{use}}\nSets: {{quantity}}\nContainer: {{size}}\nEstimated total: {{total}} ₽',
  },
} as const;
